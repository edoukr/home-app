import { choreChanges, choreEntity, log as logEvent } from "@/lib/audit-inventory";
import type { Db, Doc } from "@/lib/db";
import { shiftDay } from "@/lib/dates";
import { deleteExpense, todayIso } from "@/lib/expenses";

export const EFFORTS = ["tiny", "small", "heavy"] as const;
export type Effort = (typeof EFFORTS)[number];
export const EFFORT_LABELS: Record<Effort, string> = { tiny: "קטנה", small: "בינונית", heavy: "גדולה" };

export type Chore = {
  id: string;
  name: string;
  intervalDays: number;
  /** ms since epoch; null when it was never done. */
  lastDoneAt: number | null;
  effort: Effort;
  minutes: number | null;
  /** Fixed weekday (0 = Sunday) for a chore that has its own day, else null. Freshness does not apply to it. */
  weekday: number | null;
  /** All fixed weekdays (0 = Sunday), sorted. `weekday` is the first one. Missing on chores saved before several days were possible. */
  weekdays?: number[];
  /** The day (YYYY-MM-DD) the chore was hidden with "לא היום". It is offered again the next day. */
  skippedOn?: string;
  /** "order" is the supermarket order day. Old chores have no kind. */
  kind?: "order" | "meal";
  /** For a meal task shown as a card: the meal it belongs to (the card's small line). */
  mealName?: string;
  createdAt: number;
};

/** One tap on "done". Kept for history and the week row. Never shown as a score. */
export type ChoreLog = {
  id: string;
  choreId: string;
  doneAt: number;
  by: string;
  /** It was one of today's cards when it was done (otherwise a bonus, or done from the list). */
  card: boolean;
  /** lastDoneAt before this tap, to put it back when unticked. Missing on old logs. */
  previous?: number | null;
  /** Expenses this tap created (the supermarket order). They are removed when the tap is undone. */
  expenseIds?: string[];
};

export const DAY_MS = 86_400_000;
export const MAX_CARDS = 3;
/** Logs older than this are never needed (the week row is 7 days). */
export const LOG_WINDOW_MS = 8 * DAY_MS;

/** How often, as the chips in the form. Anything else is "אחר...", with its own number of days. */
export const PRESETS = [
  { label: "כל יום", days: 1 },
  { label: "כל שבוע", days: 7 },
  { label: "כל שבועיים", days: 14 },
  { label: "כל חודש", days: 30 },
] as const;

/** True when the days match one of the chips; false means the form opens "אחר...". */
export function isPreset(days: string): boolean {
  return PRESETS.some((p) => String(p.days) === days);
}

export const MAX_NAME_LENGTH = 60;
export const INTERVAL_RANGE = { min: 1, max: 365 } as const;
export const MINUTES_RANGE = { min: 1, max: 240 } as const;

// ---------- Freshness ----------

/** A chore with its own weekday. It shows on that day only, and moves to the next one when skipped. */
export function isFixed(chore: { weekday?: number | null; weekdays?: number[] }): boolean {
  return daysOf(chore).length > 0;
}

/** The fixed weekdays of a chore (0 = Sunday), empty when it has none. */
export function daysOf(chore: { weekday?: number | null; weekdays?: number[] }): number[] {
  if (chore.weekdays && chore.weekdays.length > 0) return chore.weekdays;
  return typeof chore.weekday === "number" ? [chore.weekday] : [];
}

/** Weekday names, Sunday first. */
export const WEEKDAY_NAMES = ["ראשון", "שני", "שלישי", "רביעי", "חמישי", "שישי", "שבת"] as const;
/** Saturday is never offered: nothing is suggested then. */
export const PICKABLE_WEEKDAYS = [0, 1, 2, 3, 4, 5] as const;

type Worn = Pick<Chore, "lastDoneAt" | "intervalDays"> & { weekday?: number | null; weekdays?: number[] };

/** Time since last done / interval. A chore that was never done counts as exactly due. Fixed-day chores do not wear. */
export function wear(chore: Worn, now: number): number {
  if (isFixed(chore)) return 0;
  if (chore.lastDoneAt === null) return 1;
  return Math.max(0, now - chore.lastDoneAt) / (chore.intervalDays * DAY_MS);
}

export function isDue(chore: Worn, now: number): boolean {
  return wear(chore, now) >= 1;
}

export type Tone = "fresh" | "time" | "past";

/** Sage while fresh, ochre when it is time, rose when well past. Never red. */
export function toneOf(ratio: number): Tone {
  if (ratio < 1) return "fresh";
  return ratio < 2 ? "time" : "past";
}

/** The bar never goes fully empty, so a chore that is due still shows a short bar. */
export const MIN_FILL = 8;

/** Bar fill in percent for a wear ratio: full when fresh, emptying as the chore gets due. */
export function fillOf(ratio: number): number {
  return Math.max(MIN_FILL, Math.round((1 - Math.min(1, ratio)) * 100));
}

// ---------- Words ----------

/** "כל יום", "כל יומיים", "כל שבוע", "כל 3 שבועות", "כל 10 ימים". */
export function intervalText(days: number): string {
  if (days === 1) return "כל יום";
  if (days === 2) return "כל יומיים";
  if (days === 7) return "כל שבוע";
  if (days === 14) return "כל שבועיים";
  if (days === 30) return "כל חודש";
  if (days % 7 === 0 && days < 30) return `כל ${days / 7} שבועות`;
  return `כל ${days} ימים`;
}

/** "ראשון", "ראשון ורביעי", "ראשון, שלישי ורביעי". */
export function daysText(days: readonly number[]): string {
  const names = days.map((d) => WEEKDAY_NAMES[d]);
  return names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ו${names[names.length - 1]}`;
}

/** "10 דק׳" or empty. */
export function minutesText(minutes: number | null): string {
  return minutes ? `${minutes} דק׳` : "";
}

/** The small line on a card: how often, and minutes when set. */
export function choreSub(chore: Pick<Chore, "intervalDays" | "minutes"> & { weekday?: number | null; weekdays?: number[]; mealName?: string }): string {
  if (chore.mealName) return chore.mealName;
  const often = isFixed(chore) ? `כל יום ${daysText(daysOf(chore))}` : intervalText(chore.intervalDays);
  return [often, minutesText(chore.minutes)].filter(Boolean).join(" · ");
}

/** What a card or a row needs to draw: plain data the client can take as props. */
export type ChoreRow = { id: string; name: string; sub: string; tone: Tone; fill: number; fixed: boolean };

/** Whole Jerusalem calendar days from one moment to a later one. */
function daysBetween(from: number, to: number): number {
  return Math.round((Date.parse(`${dayOf(to)}T00:00:00Z`) - Date.parse(`${dayOf(from)}T00:00:00Z`)) / DAY_MS);
}

/** When it was last done, or how late it is: "נעשה לפני 3 ימים", "הגיע הזמן", "עוד לא נעשה". */
export function whenText(chore: Pick<Chore, "lastDoneAt" | "intervalDays"> & { weekday?: number | null; weekdays?: number[] }, now: number): string {
  if (chore.lastDoneAt === null) return "עוד לא נעשה";
  const ago = daysBetween(chore.lastDoneAt, now);
  if (!isFixed(chore) && isDue(chore, now)) {
    const late = Math.floor((now - chore.lastDoneAt) / DAY_MS) - chore.intervalDays;
    if (late < 1) return "הגיע הזמן";
  }
  // Late or not, the line states the plain fact; the bar colour shows lateness.
  if (ago <= 0) return "נעשה היום";
  if (ago === 1) return "נעשה אתמול";
  if (ago === 2) return "נעשה לפני יומיים";
  return `נעשה לפני ${ago} ימים`;
}

export function rowOf(chore: Chore, now: number): ChoreRow {
  const ratio = wear(chore, now);
  const sub = chore.mealName ? choreSub(chore) : [whenText(chore, now), choreSub(chore)].filter(Boolean).join(" · ");
  return { id: chore.id, name: chore.name, sub, tone: toneOf(ratio), fill: fillOf(ratio), fixed: isFixed(chore) };
}

export type Group = { title: string; chores: Chore[] };

/** Every title is true for every chore under it: 1-2 days, 3-6 days, 7-14 days, longer. */
const GROUP_TITLES = ["כל יום-יומיים", "כמה פעמים בשבוע", "פעם בשבוע-שבועיים", "פעם בכמה זמן"] as const;

function groupIndex(days: number): number {
  if (days <= 2) return 0;
  if (days <= 6) return 1;
  return days <= 14 ? 2 : 3;
}

/** A fixed-day chore is grouped by days a week: 5+ every day or two, 2-4 several a week, 1 weekly. */
function groupOf(chore: Chore): number {
  if (!isFixed(chore)) return groupIndex(chore.intervalDays);
  const perWeek = new Set(daysOf(chore)).size;
  if (perWeek >= 5) return 0;
  return perWeek >= 2 ? 1 : 2;
}

function byWear(chores: readonly Chore[], now: number): Chore[] {
  return [...chores].sort(
    (a, b) => wear(b, now) - wear(a, now) || a.intervalDays - b.intervalDays || a.name.localeCompare(b.name, "he") || a.id.localeCompare(b.id),
  );
}

/** Chores grouped by how often, most worn first inside a group. Empty groups are left out. */
export function groupChores(chores: readonly Chore[], now: number): Group[] {
  const groups = GROUP_TITLES.map((title): Group => ({ title, chores: [] }));
  for (const c of byWear(chores, now)) groups[groupOf(c)].chores.push(c);
  return groups.filter((g) => g.chores.length > 0);
}

// ---------- Days and the week ----------

/** Jerusalem calendar day (YYYY-MM-DD) of a moment. */
export function dayOf(ms: number): string {
  return todayIso(new Date(ms));
}

/** 0 = Sunday, for a YYYY-MM-DD date. */
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

/** No suggestions on Shabbat (Saturday in Asia/Jerusalem). */
export function isShabbat(now: number): boolean {
  return weekdayOf(dayOf(now)) === 6;
}

/** A real YYYY-MM-DD calendar date. */
export function isDay(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && shiftDay(value, 0) === value;
}

const hourFormat = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Jerusalem" });

/** 12:00 on a day in Israel (the time a forgotten chore is given). */
export function noonOf(day: string): number {
  const utcNoon = Date.parse(`${day}T12:00:00Z`);
  const offsetHours = Number(hourFormat.format(utcNoon)) - 12;
  return utcNoon - offsetHours * 3_600_000;
}

/** How far from today the screen goes (a year), so the URL cannot ask for anything silly. */
export const MAX_DAYS_AWAY = 365;

/** The day from the URL, or today when it is missing, not a date, or too far. */
export function parseDay(raw: string | undefined, today: string): string {
  if (!raw || !isDay(raw)) return today;
  return Math.abs(Date.parse(`${raw}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) > MAX_DAYS_AWAY * DAY_MS ? today : raw;
}

/** "היום" / "אתמול" / "מחר", else the short weekday ("יום ד׳") this week, and "יום ש׳ 19/12" (plus the year when not this year) outside it. */
export function dayTitle(day: string, today: string): string {
  if (day === today) return "היום";
  if (day === shiftDay(today, -1)) return "אתמול";
  if (day === shiftDay(today, 1)) return "מחר";
  const sunday = shiftDay(today, -weekdayOf(today));
  const name = `יום ${STRIP_LABELS[weekdayOf(day)]}`;
  if (day >= sunday && day <= shiftDay(sunday, 6)) return name;
  // Outside this week the weekday alone is ambiguous: add the date, and the year when not this year.
  const [y, m, d] = day.split("-");
  return `${name} ${d}/${m}${y === today.slice(0, 4) ? "" : `/${y}`}`;
}

const DOT_LABELS = ["א", "ב", "ג", "ד", "ה", "ו", "ש"] as const;

export type Dot = { date: string; label: string; filled: boolean; today: boolean };

/** Seven dots, Sunday first. Filled when anything was done that day. Not a streak. */
export function weekDots(logs: readonly Pick<ChoreLog, "doneAt">[], now: number): Dot[] {
  const today = dayOf(now);
  const sunday = shiftDay(today, -weekdayOf(today));
  const done = new Set(logs.map((l) => dayOf(l.doneAt)));
  return DOT_LABELS.map((label, i) => {
    const date = shiftDay(sunday, i);
    return { date, label, filled: done.has(date), today: date === today };
  });
}

// ---------- Today ----------

export type Card = {
  chore: Chore;
  done: boolean;
  /** A fixed-day chore not done on its last day: that day's weekday (0 = Sunday). It stays a card until done or skipped. */
  missed?: number;
};

/** The small line of a missed fixed-day card: "היה ביום שני". A plain fact, no colour. */
export function missedText(weekday: number): string {
  return `היה ביום ${WEEKDAY_NAMES[weekday]}`;
}

/**
 * The last fixed day of a chore before today (within a week) that nobody did or skipped, or null.
 * A chore added after that day, done on or after it, or hidden with "לא היום" on or after it, was not missed.
 */
export function missedDay(chore: Chore, today: string): string | null {
  const days = daysOf(chore);
  for (let back = 1; back <= 7; back++) {
    const day = shiftDay(today, -back);
    if (!days.includes(weekdayOf(day))) continue;
    if (dayOf(chore.createdAt) > day) return null;
    if (chore.lastDoneAt !== null && dayOf(chore.lastDoneAt) >= day) return null;
    if (chore.skippedOn && chore.skippedOn >= day) return null;
    return day;
  }
  return null;
}

/** A task of a meal that falls on today. It shows as a card, before any chore. */
export type MealCard = { id: string; name: string; mealName: string; done: boolean };

/** The card of a meal task looks like a chore that is always due, so the card code stays one. */
export function mealChore(m: MealCard): Chore {
  return {
    id: m.id,
    name: m.name,
    intervalDays: 1,
    lastDoneAt: null,
    effort: "tiny",
    minutes: null,
    weekday: null,
    kind: "meal",
    mealName: m.mealName,
    createdAt: 0,
  };
}
export type Today = {
  cards: Card[];
  /** Due chores that are not on a card. */
  more: number;
  /** One optional extra, offered once every card is done. */
  bonus?: Chore;
  /** Nothing left to do today. */
  allClear: boolean;
  /** Shabbat: nothing is suggested. */
  shabbat: boolean;
  /** The "we're away" pause is on: nothing is suggested. */
  paused: boolean;
  /** There are no chores at all. */
  empty: boolean;
};

/**
 * Up to 3 cards: the most worn due chores, at most one heavy. Chores done today
 * as a card stay on screen (checked), so finishing one does not pull in another.
 * Nothing is suggested on Shabbat, and the list is never padded.
 * Meal tasks of today come first, also on Shabbat and during a pause (meals are often then).
 * A chore hidden today with "לא היום" is not offered.
 */
export function pickToday(
  allChores: readonly Chore[],
  logs: readonly ChoreLog[],
  now: number,
  mealCards: readonly MealCard[] = [],
  paused = false,
): Today {
  const today = dayOf(now);
  // A chore with the same name as a meal task today is that task: it is not offered twice.
  const taken = new Set(mealCards.map((m) => m.name.trim()));
  const free = allChores.filter((c) => !taken.has(c.name.trim()));
  const chores = free.filter((c) => c.skippedOn !== today);
  const meal: Card[] = mealCards.slice(0, MAX_CARDS).map((m) => ({ chore: mealChore(m), done: m.done }));
  const mealMore = mealCards.length - meal.length;
  const empty = allChores.length === 0;
  if (paused) return { cards: meal, more: mealMore, allClear: meal.every((c) => c.done), shabbat: false, paused: true, empty };
  if (isShabbat(now)) return { cards: meal, more: mealMore, allClear: meal.every((c) => c.done), shabbat: true, paused: false, empty };
  const room = MAX_CARDS - meal.length;
  const todayLogs = logs.filter((l) => dayOf(l.doneAt) === today);
  const doneIds = new Set(todayLogs.map((l) => l.choreId));
  const pickedIds = new Set(todayLogs.filter((l) => l.card).map((l) => l.choreId));

  // A fixed-day chore is a card on its day until it is done, and keeps its place before anything else.
  const weekday = weekdayOf(today);
  const fixedCards: Card[] = chores
    .filter((c) => daysOf(c).includes(weekday) && !doneIds.has(c.id))
    .slice(0, room)
    .map((chore) => ({ chore, done: false }));
  // A fixed-day chore missed on its last day stays a card after today's fixed ones, until done or skipped.
  const fixedIds = new Set(fixedCards.map((c) => c.chore.id));
  const missedCards: Card[] = [];
  for (const c of free) {
    const day = isFixed(c) && !fixedIds.has(c.id) && !doneIds.has(c.id) ? missedDay(c, today) : null;
    if (day) missedCards.push({ chore: c, done: false, missed: weekdayOf(day) });
  }
  const shownFixed = [...fixedCards, ...missedCards].slice(0, room);
  const picked = chores.filter((c) => pickedIds.has(c.id));
  const doneCards = [...picked.filter(isFixed), ...picked.filter((c) => !isFixed(c))].slice(0, room - shownFixed.length);
  const cards: Card[] = [...meal, ...shownFixed, ...doneCards.map((chore) => ({ chore, done: true }))];
  let heavy = doneCards.some((c) => c.effort === "heavy");

  let more = mealMore;
  for (const chore of byWear(chores.filter((c) => !isFixed(c) && !doneIds.has(c.id) && isDue(c, now)), now)) {
    if (cards.length >= MAX_CARDS || (chore.effort === "heavy" && heavy)) {
      more += 1;
      continue;
    }
    heavy ||= chore.effort === "heavy";
    cards.push({ chore, done: false });
  }

  const allClear = cards.every((c) => c.done);
  const bonusTaken = todayLogs.some((l) => !l.card);
  const bonus =
    allClear && cards.length > 0 && !bonusTaken
      ? byWear(chores.filter((c) => !isFixed(c) && !doneIds.has(c.id) && c.effort !== "heavy"), now)[0]
      : undefined;
  return { cards, more, bonus, allClear, shabbat: false, paused: false, empty };
}

/**
 * Keeps cards where they were while the screen is open: ids already shown keep their place
 * (those that are gone are dropped), new ids go at the end in the order given.
 */
export function stableOrder(prev: readonly string[], ids: readonly string[]): string[] {
  const now = new Set(ids);
  const kept = prev.filter((id) => now.has(id));
  const known = new Set(kept);
  return [...kept, ...ids.filter((id) => !known.has(id))];
}

export type IdGroup = { title: string; ids: string[] };

/**
 * Same idea as `stableOrder`, for titled groups: ids already shown keep their group and place
 * (gone ones are dropped, empty groups too), new ids go at the end of the group with their title.
 */
export function stableGroups(prev: readonly IdGroup[], next: readonly IdGroup[]): IdGroup[] {
  const alive = new Set(next.flatMap((g) => g.ids));
  const shown = new Set(prev.flatMap((g) => g.ids));
  const out = prev.map((g) => ({ title: g.title, ids: g.ids.filter((id) => alive.has(id)) }));
  for (const g of next) {
    const fresh = g.ids.filter((id) => !shown.has(id));
    if (fresh.length === 0) continue;
    const into = out.find((o) => o.title === g.title);
    if (into) into.ids.push(...fresh);
    else out.push({ title: g.title, ids: fresh });
  }
  return out.filter((g) => g.ids.length > 0);
}

/** The line on the chores screen when there are no cards: Shabbat, no chores at all, or really clean. */
export function idleText(today: Pick<Today, "shabbat" | "empty"> & { paused?: boolean }): string {
  if (today.paused) return ""; // the pause banner already says it
  if (today.shabbat) return "שבת. אין מטלות היום";
  return today.empty ? "אין מטלות" : "הכול נקי להיום";
}

/** Live line of the שירות room: why there are no cards. Empty when there are cards (no done counts). */
export function choresText(today: Today): string {
  if (today.cards.length === 0) return today.paused ? "הפסקה" : today.shabbat ? "שבת" : today.empty ? "אין מטלות" : "הכול נקי להיום";
  return "";
}

// ---------- Week strip and other days ----------

const STRIP_LABELS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"] as const;

export type StripDay = { date: string; label: string; num: number; today: boolean; selected: boolean };

/** Sunday to Saturday around the selected day. */
export function weekStrip(selected: string, today: string): StripDay[] {
  const sunday = shiftDay(selected, -weekdayOf(selected));
  return STRIP_LABELS.map((label, i) => {
    const date = shiftDay(sunday, i);
    return { date, label, num: Number(date.slice(8)), today: date === today, selected: date === selected };
  });
}

/** "We're away": first and last day (YYYY-MM-DD), both included. */
export type Pause = { from: string; to: string };

/** How much later a chore done at `lastDoneAt` is due, because the clocks stood still during the pause. */
export function pauseShift(lastDoneAt: number, pause: Pause): number {
  const start = noonOf(pause.from) - DAY_MS / 2;
  const end = start + (daysBetween(noonOf(pause.from), noonOf(pause.to)) + 1) * DAY_MS;
  return Math.max(0, end - Math.max(start, lastDoneAt));
}

/** A meal task that is not done yet, for the days ahead. */
export type MealTaskDay = { day: string; id: string; name: string; mealName: string };

/**
 * What is expected on a coming day if nothing else is done: walk forward from now, and each day
 * pick like pickToday (meal tasks first, then fixed-day chores, then the most worn; at most 3,
 * one heavy, nothing on Shabbat except meal tasks) and count those as done at noon.
 */
export function expectedFor(
  chores: readonly Chore[],
  day: string,
  now: number,
  meals: readonly MealTaskDay[] = [],
  pause?: Pause,
): Chore[] {
  // The clocks stop during a pause: what is not settled yet is counted here.
  let state = chores.map((c) => ({ ...c, lastDoneAt: pause && c.lastDoneAt !== null ? c.lastDoneAt + pauseShift(c.lastDoneAt, pause) : c.lastDoneAt }));
  let picked: Chore[] = [];
  for (let d = shiftDay(dayOf(now), 1); d <= day; d = shiftDay(d, 1)) {
    const at = noonOf(d);
    const meal = meals
      .filter((m) => m.day === d)
      .slice(0, MAX_CARDS)
      .map((m) => mealChore({ id: m.id, name: m.name, mealName: m.mealName, done: false }));
    const taken = new Set(meal.map((m) => m.name.trim()));
    const pool = state.filter((c) => !taken.has(c.name.trim()));
    picked = meal;
    if (weekdayOf(d) !== 6 && !(pause && d >= pause.from && d <= pause.to)) {
      picked = [...picked, ...pool.filter((c) => daysOf(c).includes(weekdayOf(d)))].slice(0, MAX_CARDS);
      let heavy = picked.some((c) => c.effort === "heavy");
      for (const c of byWear(pool.filter((p) => !isFixed(p) && isDue(p, at)), at)) {
        if (picked.length >= MAX_CARDS) break;
        if (c.effort === "heavy" && heavy) continue;
        heavy ||= c.effort === "heavy";
        picked.push(c);
      }
    }
    const ids = new Set(picked.map((c) => c.id));
    state = state.map((c) => (ids.has(c.id) ? { ...c, lastDoneAt: at } : c));
  }
  return picked;
}

// ---------- Validation ----------

export type ChoreField = "name" | "intervalDays" | "effort" | "minutes" | "weekday";
/**
 * `heavy` is the "משימה גדולה" toggle ("on" or ""). When it is sent, it decides the effort:
 * on = heavy, off = the current light effort (tiny or small), else small. Without it, `effort` is used as is.
 */
export type ChoreInput = { name?: string; intervalDays?: string; effort?: string; minutes?: string; weekday?: string; heavy?: string };
/** `weekday` (the first) and `weekdays` are only there when the form sent days (fixed-day chores). The input is a list like "0,3". */
export type ChoreValues = Pick<Chore, "name" | "intervalDays" | "effort" | "minutes"> & { weekday?: number; weekdays?: number[] };
export type ChoreErrors = Partial<Record<ChoreField, string>>;
export type ChoreResult = { ok: true; value: ChoreValues } | { ok: false; errors: ChoreErrors };

/** Shown when no "how often" chip was picked and no number was typed. */
export const INTERVAL_MISSING = "בוחרים כל כמה זמן";

export const CHORE_ERRORS: Record<ChoreField, string> = {
  name: `כותבים שם (עד ${MAX_NAME_LENGTH} תווים)`,
  intervalDays: `מספר ימים שלם בין ${INTERVAL_RANGE.min} ל-${INTERVAL_RANGE.max}`,
  effort: "בוחרים גודל",
  minutes: `מספר דקות שלם בין ${MINUTES_RANGE.min} ל-${MINUTES_RANGE.max}, או ריק`,
  weekday: "בוחרים יום אחד לפחות",
};

function wholeNumber(raw: string, range: { min: number; max: number }): number | undefined {
  if (!/^\d{1,4}$/.test(raw)) return undefined;
  const n = Number(raw);
  return n >= range.min && n <= range.max ? n : undefined;
}

export function isEffort(value: string): value is Effort {
  return (EFFORTS as readonly string[]).includes(value);
}

function effortOf(input: ChoreInput): string {
  const effort = (input.effort ?? "").trim();
  if (input.heavy === undefined) return effort;
  if (input.heavy === "on") return "heavy";
  return effort === "tiny" || effort === "small" ? effort : "small";
}

export function validateChore(input: ChoreInput): ChoreResult {
  const errors: ChoreErrors = {};
  const name = (input.name ?? "").trim();
  if (!name || name.length > MAX_NAME_LENGTH) errors.name = CHORE_ERRORS.name;
  const intervalDays = wholeNumber((input.intervalDays ?? "").trim(), INTERVAL_RANGE);
  if (intervalDays === undefined) {
    errors.intervalDays = (input.intervalDays ?? "").trim() === "" ? INTERVAL_MISSING : CHORE_ERRORS.intervalDays;
  }
  const effort = effortOf(input);
  if (!isEffort(effort)) errors.effort = CHORE_ERRORS.effort;
  const rawMinutes = (input.minutes ?? "").trim();
  const minutes = rawMinutes === "" ? null : wholeNumber(rawMinutes, MINUTES_RANGE);
  if (minutes === undefined) errors.minutes = CHORE_ERRORS.minutes;
  const hasWeekday = input.weekday !== undefined;
  const picked = (input.weekday ?? "").split(",").map((d) => d.trim());
  const weekdays = [...new Set(picked.map((d) => Number(d || NaN)))].sort((a, b) => a - b);
  if (hasWeekday && !weekdays.every((d) => (PICKABLE_WEEKDAYS as readonly number[]).includes(d))) errors.weekday = CHORE_ERRORS.weekday;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: {
      name,
      intervalDays: intervalDays!,
      effort: effort as Effort,
      minutes: minutes!,
      ...(hasWeekday ? { weekday: weekdays[0], weekdays } : {}),
    },
  };
}

// ---------- Starter chores ----------

type Starter = [name: string, days: number, effort: Effort, minutes?: number];

export const STARTERS: readonly Starter[] = [
  ["כלים", 1, "tiny"],
  ["ניגוב משטחים", 2, "tiny"],
  ["כביסה", 3, "small"],
  ["לקפל כביסה", 4, "tiny"],
  ["זבל ומחזור", 3, "tiny"],
  ["שואב אבק", 7, "heavy"],
  ["שטיפת רצפה", 10, "heavy"],
  ["שירותים", 7, "small"],
  ["כיור ומראה", 7, "small"],
  ["החלפת מצעים", 14, "heavy"],
  ["קרצוף מקלחת", 21, "heavy", 20],
  ["ניקוי מקרר", 30, "heavy", 15],
  ["סידור מזווה", 45, "heavy", 15],
  ["אבק גבוה", 30, "small"],
];

export const META = "chore-meta";
const SEEDED = "seeded";

/** First open: add the starter chores, once. Deleting them later never brings them back. */
export async function seedChores(db: Db, now: number): Promise<void> {
  const meta = db.repo<Doc>(META);
  if (await meta.get(SEEDED)) return;
  const repo = db.repo<Chore>("chores");
  await Promise.all(
    STARTERS.map(([name, intervalDays, effort, minutes], i) =>
      repo.set(`starter-${i}`, {
        name,
        intervalDays,
        effort,
        minutes: minutes ?? null,
        weekday: null,
        lastDoneAt: null, // no made-up past: "עוד לא נעשה" until someone ticks it
        createdAt: now,
      }),
    ),
  );
  await meta.set(SEEDED, {});
}

// ---------- Supermarket order day ----------

export const ORDER_ID = "supermarket-order";
export const ORDER_NAME = "הזמנת סופר";
/** Monday. */
export const ORDER_WEEKDAY = 1;
const ORDER_SEEDED = "order-seeded";

/** Add the supermarket order chore once, also for homes seeded before it existed. Deleting it keeps it gone. */
export async function ensureOrderChore(db: Db, now: number): Promise<void> {
  const meta = db.repo<Doc>(META);
  if (await meta.get(ORDER_SEEDED)) return;
  await db.repo<Chore>("chores").set(ORDER_ID, {
    name: ORDER_NAME,
    intervalDays: 7,
    effort: "small",
    minutes: null,
    weekday: ORDER_WEEKDAY,
    kind: "order",
    lastDoneAt: null,
    createdAt: now,
  });
  await meta.set(ORDER_SEEDED, {});
}

/** The order chore was deleted (it is never added again by itself). */
export async function orderChoreMissing(db: Db): Promise<boolean> {
  return !(await db.repo<Chore>("chores").get(ORDER_ID));
}

/** "יום הזמנת סופר" back on, after a delete. Does nothing when it is already there. */
export async function restoreOrderChore(db: Db, now: number): Promise<boolean> {
  if (!(await orderChoreMissing(db))) return false;
  await db.repo<Chore>("chores").set(ORDER_ID, {
    name: ORDER_NAME,
    intervalDays: 7,
    effort: "small",
    minutes: null,
    weekday: ORDER_WEEKDAY,
    kind: "order",
    lastDoneAt: null,
    createdAt: now,
  });
  return true;
}

// ---------- Storage ----------

type Env = Record<string, string | undefined>;

/**
 * "Now" for chores. Only the in-memory test backend can pin it (CHORES_TEST_NOW, in ms),
 * so e2e runs the same on any day, Shabbat included.
 */
export function clock(env: Env = process.env): number {
  const pinned = env.DATA_BACKEND === "memory" ? Number(env.CHORES_TEST_NOW) : NaN;
  return Number.isFinite(pinned) && pinned > 0 ? pinned : Date.now();
}

const choreRepo = (db: Db) => db.repo<Chore>("chores");
const logRepo = (db: Db) => db.repo<ChoreLog>("chore-log");

export type ChoresData = { now: number; chores: Chore[]; today: Today; dots: Dot[]; dateText: string };

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Jerusalem",
});

/** Both seed checks in one round trip. */
export async function ensureSeeded(db: Db, now: number): Promise<void> {
  await Promise.all([seedChores(db, now), ensureOrderChore(db, now)]);
}

/** Read the "היום" data without the seed checks: the chores list once, the logs once. */
export async function readChores(db: Db, now: number, mealCards: readonly MealCard[] = [], paused = false): Promise<ChoresData> {
  const [all, logs] = await Promise.all([
    choreRepo(db).list(),
    logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: now - LOG_WINDOW_MS }] }),
  ]);
  return buildChores(all, logs, now, mealCards, paused);
}

/** Everything the "היום" screen shows (seeds the starter chores on first open). */
export async function loadChores(db: Db, now: number = clock(), mealCards: readonly MealCard[] = []): Promise<ChoresData> {
  await ensureSeeded(db, now);
  return readChores(db, now, mealCards);
}

/** The "היום" screen from chores and logs already read. */
export function buildChores(
  all: Chore[],
  logs: readonly ChoreLog[],
  now: number,
  mealCards: readonly MealCard[] = [],
  paused = false,
): ChoresData {
  // Only logs of chores that still exist (deleted chores and meal task ticks are not counted), like the day list.
  const ids = new Set(all.map((c) => c.id));
  const recent = logs.filter((l) => l.doneAt >= now - LOG_WINDOW_MS && ids.has(l.choreId));
  return {
    now,
    chores: all,
    today: pickToday(all, recent, now, mealCards, paused),
    dots: weekDots(recent, now),
    dateText: dateFormat.format(new Date(now)),
  };
}

/** `by` is set when the chore was already done that day: the email of whoever did it. */
export type DoneResult = { logId: string; previous: number | null; by?: string };

/** A chore's log for a Jerusalem day has a fixed id, so "done today?" is one read and two taps cannot both write. */
export function logIdOf(choreId: string, day: string): string {
  return `${choreId}_${day}`;
}

/** Logs written before fixed ids (random ids) exist only up to this day. Later days never need the list fallback. */
export const LEGACY_LOGS_UNTIL = "2026-12-21";

/** The log of a chore on a Jerusalem day, if any. A chore is done once per day. */
export async function logOnDay(db: Db, id: string, day: string): Promise<ChoreLog | undefined> {
  const fixed = await logRepo(db).get(logIdOf(id, day));
  if (fixed || day > LEGACY_LOGS_UNTIL) return fixed;
  // An old log with a random id: only the logs of that day are read, not the chore's whole history.
  const start = noonOf(day) - DAY_MS;
  const logs = await logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: start }] });
  return logs.filter((l) => l.choreId === id && dayOf(l.doneAt) === day).sort((a, b) => b.doneAt - a.doneAt)[0];
}

/** Already done that day: the result of the first tap, so a second tap changes nothing. */
async function alreadyDone(db: Db, id: string, day: string): Promise<DoneResult | undefined> {
  const existing = await logOnDay(db, id, day);
  if (!existing || !(await choreRepo(db).get(id))) return undefined;
  return { logId: existing.id, previous: existing.previous ?? null, by: existing.by };
}

/** The ids of the chores done today (that still exist). No names: chores never say who. */
export async function doneToday(db: Db, now: number = clock()): Promise<string[]> {
  const today = dayOf(now);
  const [logs, chores] = await Promise.all([
    logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: now - DAY_MS }] }),
    choreRepo(db).list(),
  ]);
  const ids = new Set(chores.map((c) => c.id));
  return [...new Set(logs.filter((l) => dayOf(l.doneAt) === today && ids.has(l.choreId)).map((l) => l.choreId))];
}

/** Remember the expenses a tap created, so undoing the tap removes them. */
export async function linkExpenses(db: Db, logId: string, expenseIds: string[]): Promise<void> {
  if (expenseIds.length > 0) await logRepo(db).update(logId, { expenseIds });
}

/**
 * Write the day's log (fixed id: the second of two taps at once finds it taken) and move the chore's clock.
 * Returns the first tap's result when the day already has a log.
 */
async function recordDone(
  db: Db,
  id: string,
  doneAt: number,
  by: string,
  card: boolean,
  clockTo: (lastDoneAt: number | null) => number | undefined,
): Promise<DoneResult | undefined> {
  const chore = await choreRepo(db).get(id);
  if (!chore) return undefined;
  const previous = chore.lastDoneAt;
  const day = dayOf(doneAt);
  const logId = logIdOf(id, day);
  if (!(await logRepo(db).insert(logId, { choreId: id, doneAt, by, card, previous }))) return alreadyDone(db, id, day);
  const updated = await choreRepo(db).mutate(id, (c) => {
    const to = clockTo(c.lastDoneAt);
    return to === undefined ? undefined : { lastDoneAt: to };
  });
  if (updated) await logEvent(db, by, "done", choreEntity(updated));
  return { logId, previous };
}

/**
 * Done = last done is now. Returns what is needed to undo. Done again the same day: nothing changes.
 * `card`: the tap was on one of today's cards (the phone knows). Left out, it is looked up.
 */
export async function markDone(db: Db, id: string, by: string, now: number = clock(), card?: boolean): Promise<DoneResult | undefined> {
  const again = await alreadyDone(db, id, dayOf(now));
  if (again) return again;
  const onCard = card ?? (await readChores(db, now)).today.cards.some((c) => c.chore.id === id && !c.done);
  return recordDone(db, id, now, by, onCard, () => now);
}

/**
 * Put the chore back as it was. Leaves it alone when it was done again since.
 * With an `actor`, a log made by someone else is left alone.
 */
export async function undoDone(db: Db, id: string, logId: string, previous: number | null, actor = ""): Promise<void> {
  const entry = await logRepo(db).get(logId);
  if (!entry || entry.choreId !== id) return;
  if (actor && entry.by !== actor) return;
  const chore = await choreRepo(db).mutate(id, (c) => (c.lastDoneAt === entry.doneAt ? { lastDoneAt: previous } : undefined));
  await logRepo(db).delete(logId);
  if (chore) await logEvent(db, actor, "undone", choreEntity(chore));
}

/**
 * When the chore was last done once this (removed) log is gone. A tap records the time before it (`previous`),
 * so one read of the log on that day confirms it. Without that (an old log, a time no log has) the chore's logs are read.
 */
async function restoredClock(db: Db, entry: ChoreLog): Promise<number | null> {
  if (entry.previous === null) return null;
  if (typeof entry.previous === "number" && (await logRepo(db).get(logIdOf(entry.choreId, dayOf(entry.previous))))) return entry.previous;
  const rest = await logRepo(db).list({ where: [{ field: "choreId", op: "==", value: entry.choreId }] });
  const times = [...rest.map((l) => l.doneAt), ...(typeof entry.previous === "number" ? [entry.previous] : [])];
  return times.length > 0 ? Math.max(...times) : null;
}

/**
 * Remove one log. The chore goes back to the newest remaining log (or the value it had before this tap),
 * or to null. A chore that was done again later keeps its newer time. Returns false when the log is gone.
 */
export async function undoLog(db: Db, logId: string, actor = ""): Promise<boolean> {
  const entry = await logRepo(db).get(logId);
  if (!entry) return false;
  await logRepo(db).delete(logId);
  for (const expenseId of entry.expenseIds ?? []) await deleteExpense(db, expenseId, actor);
  const restored = await restoredClock(db, entry);
  const chore = await choreRepo(db).mutate(entry.choreId, (c) => (c.lastDoneAt === entry.doneAt ? { lastDoneAt: restored } : undefined));
  if (chore) await logEvent(db, actor, "undone", choreEntity(chore));
  return true;
}

/**
 * Untick a chore that was done today: the latest tap today is removed and the
 * chore goes back to when it was last done before. Returns false when there is nothing to untick.
 */
export async function undoToday(db: Db, id: string, now: number = clock(), actor = ""): Promise<boolean> {
  const log = await logOnDay(db, id, dayOf(now));
  return log ? undoLog(db, log.id, actor) : false;
}

/**
 * Record a chore as done on an earlier day (noon, Israel time), for a day that was forgotten.
 * `lastDoneAt` only moves when that is newer than what it was. A future day records nothing.
 */
export async function markDoneOn(db: Db, id: string, day: string, by: string, now: number = clock()): Promise<DoneResult | undefined> {
  if (!isDay(day) || day > dayOf(now)) return undefined;
  const again = await alreadyDone(db, id, day);
  if (again) return again;
  const doneAt = noonOf(day);
  return recordDone(db, id, doneAt, by, false, (last) => (last === null || last < doneAt ? doneAt : undefined));
}

export type SaveResult =
  | { ok: true; chore: Chore }
  | { ok: false; errors: ChoreErrors }
  | { ok: false; notFound: true };

/** "מתי נעשתה לאחרונה?" on a new chore. `never` (the default) is "מזמן": due now, "עוד לא נעשה". */
export type LastDone = "never" | "today" | "week";

/** Anything unknown (a bad form value) reads as "מזמן". */
export function parseLastDone(value: unknown): LastDone {
  return value === "today" || value === "week" ? value : "never";
}

/**
 * A new chore says "עוד לא נעשה" unless the person says it was done: "היום" also writes a log line,
 * "לפני שבוע" only moves the clock.
 */
export async function addChore(db: Db, input: ChoreInput, now: number = clock(), actor = "", last: LastDone = "never"): Promise<SaveResult> {
  const result = validateChore(input);
  if (!result.ok) return result;
  const lastDoneAt = last === "today" ? now : last === "week" ? now - 7 * DAY_MS : null;
  const chore = await choreRepo(db).create({ ...result.value, weekday: result.value.weekday ?? null, weekdays: result.value.weekdays ?? [], skippedOn: "", lastDoneAt, createdAt: now });
  await logEvent(db, actor, "add", choreEntity(chore));
  if (last === "today") await logRepo(db).insert(logIdOf(chore.id, dayOf(now)), { choreId: chore.id, doneAt: now, by: actor, card: false, previous: null });
  return { ok: true, chore };
}

export async function updateChore(db: Db, id: string, input: ChoreInput, actor = ""): Promise<SaveResult> {
  const result = validateChore(input);
  if (!result.ok) return result;
  let before: Chore | undefined;
  const chore = await choreRepo(db).mutate(id, (c) => {
    before = c;
    return { ...result.value, weekday: result.value.weekday ?? null, weekdays: result.value.weekdays ?? [] };
  });
  if (!chore) return { ok: false, notFound: true };
  const changes = choreChanges(before!, chore);
  if (changes.length > 0) await logEvent(db, actor, "edit", choreEntity(chore), changes);
  return { ok: true, chore };
}

/** "לא היום": hide the chore for today without logging it. It is offered again tomorrow. False when it is gone. */
export async function skipToday(db: Db, id: string, now: number = clock()): Promise<boolean> {
  return !!(await choreRepo(db).mutate(id, () => ({ skippedOn: dayOf(now) })));
}

/** Take back "לא היום". */
export async function unskip(db: Db, id: string): Promise<void> {
  await choreRepo(db).mutate(id, (c) => (c.skippedOn ? { skippedOn: "" } : undefined));
}

export async function deleteChore(db: Db, id: string, actor = ""): Promise<void> {
  const before = actor ? await choreRepo(db).get(id) : undefined;
  await choreRepo(db).delete(id);
  if (before) await logEvent(db, actor, "delete", choreEntity(before));
}

export async function getChore(db: Db, id: string): Promise<Chore | undefined> {
  return choreRepo(db).get(id);
}

// ---------- A day on the screen ----------

export type DayLogRow = { id: string; choreId: string; name: string };
export type DayKind = "today" | "past" | "future";

export type DayData = {
  day: string;
  kind: DayKind;
  title: string;
  strip: StripDay[];
  prevWeek: string;
  nextWeek: string;
  logs: DayLogRow[];
  /** Future days: what is expected. */
  expected: { id: string; name: string; sub: string }[];
  shabbat: boolean;
  /** Every chore, to add a forgotten one. */
  choices: { id: string; name: string }[];
};

/** The logs of one day, oldest first, for chores that still exist. Meal task ticks are not chores and are left out. */
export async function logsForDay(db: Db, day: string): Promise<(ChoreLog & { name: string })[]> {
  const noon = noonOf(day);
  const [logs, chores] = await Promise.all([
    logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: noon - DAY_MS }, { field: "doneAt", op: "<=", value: noon + DAY_MS }] }),
    choreRepo(db).list(),
  ]);
  return dayLogsOf(logs, chores, day);
}

/** The logs of one day, oldest first, from logs and chores already read. */
export function dayLogsOf(logs: readonly ChoreLog[], chores: readonly Chore[], day: string): (ChoreLog & { name: string })[] {
  const names = new Map(chores.map((c) => [c.id, c.name]));
  return logs
    .filter((l) => dayOf(l.doneAt) === day && names.has(l.choreId))
    .sort((a, b) => a.doneAt - b.doneAt || a.id.localeCompare(b.id))
    .map((l) => ({ ...l, name: names.get(l.choreId)! }));
}

/** The time range of logs the strip of a day's week needs (a day of slack on both sides for the time zone). */
export function weekLogRange(day: string): { from: number; to: number } {
  const sunday = shiftDay(day, -weekdayOf(day));
  return { from: noonOf(sunday) - DAY_MS, to: noonOf(shiftDay(sunday, 6)) + DAY_MS };
}

/** Everything the screen needs for one day: the week strip, the header, that day's logs and what is expected. */
export async function loadDay(db: Db, day: string, now: number = clock(), meals: readonly MealTaskDay[] = []): Promise<DayData> {
  await ensureSeeded(db, now);
  const range = weekLogRange(day);
  const [logs, chores] = await Promise.all([
    logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: range.from }, { field: "doneAt", op: "<=", value: range.to }] }),
    choreRepo(db).list(),
  ]);
  return buildDay(day, now, chores, logs, meals);
}

/** One day on the screen from what was read: chores and logs around its week. */
export function buildDay(
  day: string,
  now: number,
  chores: readonly Chore[],
  logs: readonly ChoreLog[],
  meals: readonly MealTaskDay[],
  pause?: Pause,
): DayData {
  const today = dayOf(now);
  const range = weekLogRange(day);
  const weekLogs = logs.filter((l) => l.doneAt >= range.from && l.doneAt <= range.to);
  const dayLogs = dayLogsOf(weekLogs, chores, day);
  const kind: DayKind = day === today ? "today" : day < today ? "past" : "future";
  return {
    day,
    kind,
    title: dayTitle(day, today),
    strip: weekStrip(day, today),
    prevWeek: shiftDay(day, -7),
    nextWeek: shiftDay(day, 7),
    logs: dayLogs.map((l) => ({ id: l.id, choreId: l.choreId, name: l.name })),
    expected: kind === "future" ? expectedFor([...chores], day, now, meals, pause).map((c) => ({ id: c.id, name: c.name, sub: choreSub(c) })) : [],
    shabbat: weekdayOf(day) === 6,
    choices: [...chores].filter((c) => !dayLogs.some((l) => l.choreId === c.id)).sort((a, b) => a.name.localeCompare(b.name, "he") || a.id.localeCompare(b.id)).map((c) => ({ id: c.id, name: c.name })),
  };
}
