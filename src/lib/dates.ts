const dayMs = 86_400_000;

function utc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** Move a date (YYYY-MM-DD) by whole days. */
export function shiftDay(date: string, delta: number): string {
  return new Date(utc(date) + delta * dayMs).toISOString().slice(0, 10);
}

const numeric = new Intl.DateTimeFormat("he-IL", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

/** "03/12/2026" (DD/MM/YYYY, never the phone's own order). */
export function formatDate(date: string): string {
  const part = (type: string) => numeric.formatToParts(utc(date)).find((p) => p.type === type)!.value;
  return `${part("day")}/${part("month")}/${part("year")}`;
}

/** "30/11" this year, "30/11/2026" any other year (so a past month never reads as the coming one). */
export function shortDate(date: string, today: string): string {
  const [y, m, d] = date.split("-");
  return `${d}/${m}${y === today.slice(0, 4) ? "" : `/${y}`}`;
}

/** "היום", "אתמול", else "03/12/2026". */
export function dateText(date: string, today: string): string {
  if (date === today) return "היום";
  if (date === shiftDay(today, -1)) return "אתמול";
  return formatDate(date);
}

const weekdayFmt = new Intl.DateTimeFormat("he-IL", { weekday: "long", timeZone: "UTC" });

/** "שישי" for a YYYY-MM-DD date. */
export function weekdayName(date: string): string {
  return weekdayFmt.format(new Date(utc(date))).replace(/^יום /, "");
}

/** Whole days from `from` to `to` (both YYYY-MM-DD). Negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / dayMs);
}

const SHORT_DAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/** "יום ד׳" for a YYYY-MM-DD date. */
export function shortWeekday(date: string): string {
  return `יום ${SHORT_DAYS[new Date(utc(date)).getUTCDay()]}`;
}

/**
 * A date as people say it: "היום", "מחר", "אתמול", else "יום ד׳ 23/12" (short weekday and
 * day/month, one style for every other day). "today" (Asia/Jerusalem) comes from the caller.
 */
export function dayWhen(date: string, today: string): string {
  const diff = daysBetween(today, date);
  if (diff === 0) return "היום";
  if (diff === 1) return "מחר";
  if (diff === -1) return "אתמול";
  const [y, m, d] = date.split("-");
  // Outside the current year the year is shown, so "11/09" never reads as a past date.
  return `${shortWeekday(date)} ${d}/${m}${y === today.slice(0, 4) ? "" : `/${y}`}`;
}

/** Like `dayWhen`, but a day later this week (Sunday to Saturday) is the weekday alone: "יום ה׳". */
export function dayWhenInWeek(date: string, today: string): string {
  const diff = daysBetween(today, date);
  const weekday = new Date(utc(today)).getUTCDay();
  return diff >= 2 && diff <= 6 - weekday ? shortWeekday(date) : dayWhen(date, today);
}

/** "אתמול", or the weekday alone ("יום ו׳") for an earlier day this week (Sunday to Saturday), else like `dayWhen`. */
export function pastDayInWeek(date: string, today: string): string {
  const diff = daysBetween(today, date);
  const weekday = new Date(utc(today)).getUTCDay();
  return diff <= -2 && diff >= -weekday ? shortWeekday(date) : dayWhen(date, today);
}

/** The day of text typed as 11/12/2026 (or 11.12.26, 11122026), in the words of the lists ("היום", "יום ש׳"). "" when it is not a real date. */
export function weekdayHint(text: string, today: string): string {
  const iso = parseTypedDate(text);
  return iso ? dayWhenInWeek(iso, today) : "";
}

/**
 * The day, month and year of typed date text, or null when it does not have a date's shape.
 * Forms: 11/12/2026, 11.12.26, 11-12-2026, 11 12 2026 (day first), and digits alone for the
 * iPhone keypad: 11122026 (DDMMYYYY), 111226 (DDMMYY), and 1112 (DDMM, the next 11/12 from
 * `today`; only when `today` is given). Not checked for being a real date.
 */
export function typedDateParts(text: string, today?: string): [number, number, number] | null {
  const t = text.trim();
  const year2 = (y: string) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  const sep = /^(\d{1,2})[/.,\-\s]+(\d{1,2})[/.,\-\s]+(\d{4}|\d{2})$/.exec(t);
  if (sep) return [Number(sep[1]), Number(sep[2]), year2(sep[3])];
  const digits = /^(\d{2})(\d{2})(\d{4}|\d{2})?$/.exec(t);
  if (!digits) return null;
  const [day, month] = [Number(digits[1]), Number(digits[2])];
  if (digits[3]) return [day, month, year2(digits[3])];
  if (!today) return null;
  const year = Number(today.slice(0, 4));
  const past = isRealDate(year, month, day) && `${today.slice(0, 4)}-${digits[2]}-${digits[1]}` < today;
  return [day, month, past ? year + 1 : year];
}

function isRealDate(y: number, m: number, d: number): boolean {
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Typed date text (see typedDateParts) to YYYY-MM-DD. "" when it is not a real date. */
export function parseTypedDate(text: string, today?: string): string {
  const parts = typedDateParts(text, today);
  if (!parts || !isRealDate(parts[2], parts[1], parts[0])) return "";
  const [d, m, y] = parts;
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
