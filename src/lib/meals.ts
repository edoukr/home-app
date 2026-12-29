import { randomUUID } from "node:crypto";
import type { Db } from "@/lib/db";
import { dayWhen, formatDate, parseTypedDate, shiftDay, typedDateParts } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import { chipLow, listItems, MAX_NAME_LENGTH, needsBuying, STATE_LABELS, type Item } from "@/lib/inventory";
import { convertQty, parseLine, qtyLabel, scaleLine, sumQty } from "@/lib/meal-amounts";
import { formatAmount, round2, type Unit } from "@/lib/units";
import type { MealTask } from "@/lib/meal-tasks";
import { loadSections, ONE_OFFS, type OneOff, type Section } from "@/lib/shopping";

export const COLLECTION = "meals";
export const MAX_GUESTS = 99;
export const DEFAULT_GUESTS = 4;
export const MAX_DISHES = 30;
export const MAX_INGREDIENTS = 60;

export type Dish = { id: string; name: string; ingredients: string[] };
export type Meal = {
  id: string;
  name: string;
  /** YYYY-MM-DD, Jerusalem. */
  date: string;
  /** HH:MM, 24h. */
  time: string;
  guests: number;
  dishes: Dish[];
  /** Taps on the shopping part: ingredient key -> forced state. */
  overrides: Record<string, "have" | "buy">;
  /** Ingredient keys a person sent to the shopping list ("הוספה לרשימה"). Nothing goes on the list without it. */
  listed?: string[];
  /** Prep and house tasks. Missing on meals from before tasks. */
  tasks?: MealTask[];
  /** What the meal cost, in agorot, once it was saved after the meal. */
  cost?: number;
  /** The expense that the cost made. */
  expenseId?: string;
  createdAt: string;
};

export type MealInput = { name: string; date: string; time: string; guests: string };
export type MealField = keyof MealInput;
export type MealErrors = Partial<Record<MealField, string>>;
export type ValidMeal = { name: string; date: string; time: string; guests: number };

export const ERRORS = {
  name: `צריך שם לארוחה (עד ${MAX_NAME_LENGTH} תווים)`,
  date: "תאריך כזה: 11/12/2026",
  time: "שעה כזו: 20:00",
  guests: `מספר אורחים בין 1 ל-${MAX_GUESTS}`,
  dish: `צריך שם למנה (עד ${MAX_NAME_LENGTH} תווים)`,
  dishes: `אפשר עד ${MAX_DISHES} מנות`,
  ingredients: `אפשר עד ${MAX_INGREDIENTS} מרכיבים במנה`,
} as const;

const squash = (s: string) => s.trim().replace(/\s+/g, " ");

/** The name used to match an ingredient to the pantry: no niqqud, quotes or extra spaces, lower case. */
export function normalizeName(name: string): string {
  return squash(
    name
      .normalize("NFKD")
      .replace(/[֑-ׇ̀-ͯ]/g, "")
      .replace(/["'`׳״.,;:!?()]/g, "")
      .toLowerCase(),
  );
}

/** "11/12/2026", "11.12.26", "11122026", "1112" to YYYY-MM-DD. "" when it is not a real date. */
export function parseDateInput(text: string): string {
  return parseTypedDate(text, todayIso(new Date()));
}

/** "20:00", "8:30" or "2000" to HH:MM. "" when it is not a time. */
export function parseTimeInput(text: string): string {
  const m = /^\s*(\d{1,2}):?(\d{2})\s*$/.exec(text);
  if (!m) return "";
  const [h, min] = [Number(m[1]), Number(m[2])];
  if (h > 23 || min > 59) return "";
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

const MONTHS = ["ינואר", "פברואר", "מרץ", "אפריל", "מאי", "יוני", "יולי", "אוגוסט", "ספטמבר", "אוקטובר", "נובמבר", "דצמבר"];

/** Why a typed date is wrong: "אין 31 בפברואר" when it has the date shape but does not exist, else the format example. */
export function dateError(text: string): string {
  const parts = typedDateParts(text, todayIso(new Date()));
  if (!parts) return ERRORS.date;
  const [day, month] = parts;
  return month >= 1 && month <= 12 && day >= 1 ? `אין ${day} ב${MONTHS[month - 1]}` : "התאריך לא קיים";
}

/** Why a typed time is wrong: "אין שעה 25:00" when it has the time shape but does not exist, else the format example. */
export function timeError(text: string): string {
  const m = /^\s*(\d{1,2}):?(\d{2})\s*$/.exec(text);
  return m ? `אין שעה ${m[1].padStart(2, "0")}:${m[2]}` : ERRORS.time;
}

export function validateMeal(input: MealInput): { ok: true; value: ValidMeal } | { ok: false; errors: MealErrors } {
  const errors: MealErrors = {};
  const name = squash(input.name);
  if (!name || name.length > MAX_NAME_LENGTH) errors.name = ERRORS.name;
  const date = parseDateInput(input.date);
  if (!date) errors.date = dateError(input.date);
  const time = parseTimeInput(input.time);
  if (!time) errors.time = timeError(input.time);
  const guests = /^\d{1,3}$/.test(input.guests.trim()) ? Number(input.guests) : 0;
  if (guests < 1 || guests > MAX_GUESTS) errors.guests = ERRORS.guests;
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value: { name, date, time, guests } };
}

/** Jerusalem clock time (HH:MM, 24h) of a moment. */
export function timeOf(now: Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jerusalem", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now);
}

const stamp = (m: Pick<Meal, "date" | "time">) => `${m.date} ${m.time}`;
const byTime = (a: Meal, b: Meal) => stamp(a).localeCompare(stamp(b)) || a.id.localeCompare(b.id);

/** Upcoming (soonest first) and past (latest first). A meal is past once its time has passed. */
export function splitMeals(meals: readonly Meal[], now: Date): { upcoming: Meal[]; past: Meal[] } {
  const current = `${todayIso(now)} ${timeOf(now)}`;
  return {
    upcoming: meals.filter((m) => stamp(m) >= current).sort(byTime),
    past: meals.filter((m) => stamp(m) < current).sort((a, b) => byTime(b, a)),
  };
}

/** "אדם אחד", "8 אנשים". */
export function guestsText(n: number): string {
  return n === 1 ? "אדם אחד" : `${n} אנשים`;
}

/** The line of a meal (band and rows): "מחר · 20:00 · 8 אנשים", "יום ו׳ 11/12 · 20:00 · 8 אנשים". */
export function mealLine(meal: Pick<Meal, "date" | "time" | "guests">, today: string): string {
  return `${dayWhen(meal.date, today)} · ${meal.time} · ${guestsText(meal.guests)}`;
}

/** How far ahead the home tile looks for a meal. */
export const HOME_MEAL_DAYS = 7;

/** The home kitchen tile line: "ארוחת שישי · מחר · 7 לקנות". Only the next meal within a week. */
export async function loadHomeMeal(db: Db, now: Date = new Date()): Promise<{ text: string; href: string } | undefined> {
  const [meals, items] = await Promise.all([listMeals(db), listItems(db)]);
  const today = todayIso(now);
  const next = splitMeals(meals, now).upcoming.find((m) => m.date <= shiftDay(today, HOME_MEAL_DAYS));
  if (!next) return undefined;
  return { text: `${next.name} · ${dayWhen(next.date, today)} · ${chipText(next, pantryFor(next, meals, items, now)).text}`, href: `/meals/${next.id}` };
}

/** Ingredients typed one per line or comma separated. Empty lines and repeats are dropped. */
export function parseIngredients(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(/[\n,،]/)
    .map(squash)
    .filter((s) => {
      const key = normalizeName(s);
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** In stock: counted items with some left, others not marked "נגמר". */
export function inStock(item: Item): boolean {
  return item.counted ? item.amount > 0 : item.state !== "out";
}

export type IngredientRow = {
  key: string;
  name: string;
  status: "have" | "buy";
  /** In the pantry with enough: stocked and not low. */
  inPantry: boolean;
  /** How much the pantry has: "יש 1", "יש", "נגמר בקרוב", "נגמר". "" when it is not a pantry item. */
  pantry: string;
  /** The pantry item, when there is one. */
  itemId: string;
  /** What the dishes need, when an amount was typed (added up over the dishes). */
  need: { qty: number; unit: Unit } | null;
  /** A cooking measure typed for it ("2 כוסות"): only checks the pantry has the item, no amounts compared. */
  measure: string;
  /** How much is missing (need minus the pantry), when there is an amount. 0 when the pantry has enough. */
  missing: number | null;
};

/** What the pantry has of an item: "יש 3" (counted), "יש", "נגמר בקרוב" or "נגמר". */
export function pantryText(item: Item): string {
  if (!item.counted) return STATE_LABELS[item.state];
  return item.amount > 0 ? `יש ${formatAmount(item.amount, item.unit)}` : "נגמר";
}

/**
 * Every ingredient of the meal once (by normalized name): "have" when the pantry has enough, else "buy"
 * (not in the pantry, out, or low). A tap overrides.
 */
export function ingredientRows(meal: Pick<Meal, "dishes" | "overrides">, items: readonly Item[]): IngredientRow[] {
  const pantry = new Map<string, Item>();
  for (const i of items) if (!pantry.has(normalizeName(i.name))) pantry.set(normalizeName(i.name), i);
  const names = new Map<string, string>();
  const amounts = new Map<string, { qty: number; unit: Unit }[]>();
  const measures = new Map<string, string[]>();
  for (const dish of meal.dishes) {
    for (const line of dish.ingredients) {
      const p = parseLine(line);
      const key = normalizeName(p.name);
      if (!names.has(key)) names.set(key, p.name);
      if (p.qty !== null && p.measure) measures.set(key, [...(measures.get(key) ?? []), qtyLabel(p.qty, p.unit, p.measure)]);
      else if (p.qty !== null) amounts.set(key, [...(amounts.get(key) ?? []), { qty: p.qty, unit: p.unit }]);
    }
  }
  return [...names].map(([key, name]) => {
    const item = pantry.get(key);
    const need = sumQty(amounts.get(key) ?? []);
    // The pantry amount in the unit of the need. null when it is not counted or the units do not match.
    const have = need && item?.counted ? convertQty(item.amount, item.unit, need.unit) : null;
    const inPantry = !!item && inStock(item) && (have !== null && need ? have >= need.qty : !chipLow(item));
    const missing = need ? (have === null ? (inPantry ? 0 : need.qty) : round2(Math.max(0, need.qty - have))) : null;
    const measure = (measures.get(key) ?? []).join(" + ");
    const has = item ? (measure && !need && inPantry ? "יש" : pantryText(item)) : "";
    return {
      key,
      name,
      inPantry,
      pantry: need ? [`צריך ${qtyLabel(need.qty, need.unit)}`, has].filter(Boolean).join(" · ") : [measure, has].filter(Boolean).join(" · "),
      measure,
      itemId: item?.id ?? "",
      status: meal.overrides[key] ?? (inPantry ? "have" : "buy"),
      need,
      missing,
    };
  });
}

/** Take what a meal uses (up to what is left) out of the counted pantry amounts. Returns a new list. */
function takeStock(meal: Pick<Meal, "dishes" | "overrides">, items: readonly Item[]): Item[] {
  const left = new Map(items.map((i) => [i.id, i.amount]));
  for (const r of ingredientRows(meal, items)) {
    const item = items.find((i) => i.id === r.itemId);
    if (!r.need || !item?.counted) continue;
    const now = left.get(item.id)!;
    const have = convertQty(now, item.unit, r.need.unit);
    const used = have === null ? null : convertQty(Math.min(have, r.need.qty), r.need.unit, item.unit);
    if (used !== null) left.set(item.id, round2(Math.max(0, now - used)));
  }
  return items.map((i) => ({ ...i, amount: left.get(i.id)! }));
}

/**
 * The pantry as the meal sees it: upcoming meals share it, the earliest meal uses stock first and a later
 * meal sees only what is left. A meal that is over sees the whole pantry.
 */
export function pantryFor(meal: Meal, meals: readonly Meal[], items: readonly Item[], now: Date): Item[] {
  if (!isUpcoming(meal, now)) return [...items];
  let left = [...items];
  for (const earlier of meals.filter((m) => isUpcoming(m, now)).sort(byTime)) {
    if (earlier.id === meal.id) break;
    left = takeStock(earlier, left);
  }
  return left;
}

/** Pantry item id -> names of the upcoming meals that need it (the item is on the list as a pantry line). */
export function pantryMealNames(meals: readonly Meal[], items: readonly Item[], now: Date): Map<string, string[]> {
  const onList = new Set(items.filter(needsBuying).map((i) => i.id));
  const out = new Map<string, string[]>();
  for (const meal of meals.filter((m) => isUpcoming(m, now)).sort(byTime)) {
    for (const r of ingredientRows(meal, pantryFor(meal, meals, items, now))) {
      if (r.status === "buy" && onList.has(r.itemId)) out.set(r.itemId, [...(out.get(r.itemId) ?? []), meal.name]);
    }
  }
  return out;
}

/** Pantry item id -> what the upcoming meals still need to buy of it, added up (only meals with an amount). */
export function pantryMealNeeds(meals: readonly Meal[], items: readonly Item[], now: Date): Map<string, { qty: number; unit: Unit }> {
  const onList = new Set(items.filter(needsBuying).map((i) => i.id));
  const parts = new Map<string, { qty: number; unit: Unit }[]>();
  for (const meal of meals.filter((m) => isUpcoming(m, now)).sort(byTime)) {
    for (const r of ingredientRows(meal, pantryFor(meal, meals, items, now))) {
      if (r.status !== "buy" || !onList.has(r.itemId) || !r.need) continue;
      parts.set(r.itemId, [...(parts.get(r.itemId) ?? []), { qty: r.missing || r.need.qty, unit: r.need.unit }]);
    }
  }
  const out = new Map<string, { qty: number; unit: Unit }>();
  for (const [id, list] of parts) out.set(id, sumQty(list)!);
  return out;
}

/** The chip of an ingredient: "יש" (true for every place), "נקנה" (done, but not from the pantry) or "לקנות". */
export function statusText(row: Pick<IngredientRow, "status" | "inPantry"> & Partial<Pick<IngredientRow, "need" | "missing">>): string {
  if (row.status === "buy") return row.need ? `לקנות ${qtyLabel(row.missing || row.need.qty, row.need.unit)}` : "לקנות";
  return row.inPantry ? "יש" : "נקנה";
}

/** The chip on a row: "3 לקנות", "הכול מוכן", or "אין מנות" before any dish. */
export function chipText(meal: Pick<Meal, "dishes" | "overrides">, items: readonly Item[]): { text: string; ready: boolean } {
  if (meal.dishes.length === 0) return { text: "אין מנות", ready: false };
  const buy = ingredientRows(meal, items).filter((r) => r.status === "buy").length;
  return buy === 0 ? { text: "הכול מוכן", ready: true } : { text: `${buy} לקנות`, ready: false };
}

export const mealGroup = (name: string) => `ארוחה: ${name}`;

const repo = (db: Db) => db.repo<Meal>(COLLECTION);

export async function listMeals(db: Db): Promise<Meal[]> {
  return repo(db).list();
}

export async function getMeal(db: Db, id: string): Promise<Meal | undefined> {
  return repo(db).get(id);
}

/** Only a meal that is still to come puts lines on the list. */
export const isUpcoming = (meal: Meal, now: Date): boolean => splitMeals([meal], now).upcoming.length === 1;

/** Whole collections the caller already read, so a sync does not list them again. */
type Loaded = { oneOffs?: OneOff[]; meals?: Meal[]; items?: Item[] };

/**
 * Put the meal's "buy" ingredients on the shopping list as one-offs grouped "ארוחה: <name>", and take off the rest.
 * A meal that is over puts nothing on the list. An ingredient that is a pantry item that is low or ran out
 * uses the pantry line (it is on the list already), not a second one.
 */
export async function syncShopping(db: Db, mealId: string, now: Date = new Date(), loaded: Loaded = {}): Promise<void> {
  const oneOffs = db.repo<OneOff>(ONE_OFFS);
  const [all, allMeals, items] = await Promise.all([
    loaded.oneOffs ?? oneOffs.list(),
    loaded.meals ?? listMeals(db),
    loaded.items ?? listItems(db),
  ]);
  const found = allMeals.find((m) => m.id === mealId);
  const mine = all.filter((o) => o.mealId === mealId);
  const meal = found && isUpcoming(found, now) ? found : undefined;
  const pantry = new Map(items.map((i) => [normalizeName(i.name), i]));
  // A pantry item that is low or out is on the list already as its own line (it shows the meal): no second line.
  const rows = meal ? ingredientRows(meal, pantryFor(meal, allMeals, items, now)) : [];
  const confirmed = new Set(meal?.listed ?? []);
  // Only what a person sent to the list (rule 8: never add silently).
  const wanted = rows.filter((x) => x.status === "buy" && confirmed.has(x.key)).filter((r) => {
    const item = pantry.get(r.key);
    return !item || !needsBuying(item);
  });
  // A confirmation ends when the ingredient is no longer missing: it comes back as a suggestion, not by itself.
  const stale = [...confirmed].filter((k) => !rows.some((x) => x.key === k && x.status === "buy"));
  // (`stale` is empty without a meal, and a confirmed key means the list exists.)
  if (stale.length > 0) await repo(db).mutate(mealId, (m) => ({ listed: m.listed!.filter((k) => !stale.includes(k)) }));
  const keys = new Set(wanted.map((r) => r.key));
  for (const o of mine) if (!keys.has(o.mealKey ?? "")) await oneOffs.delete(o.id);
  if (!meal) return;
  const group = mealGroup(meal.name);
  for (const r of wanted) {
    const have = mine.find((o) => o.mealKey === r.key);
    const buy = r.need ? { amount: r.missing || r.need.qty, unit: r.need.unit } : { amount: null, unit: null };
    // A typed line with the same name is the same thing: the meal takes it over (one line, not two).
    const typed = have ? undefined : all.find((o) => !o.mealId && normalizeName(o.name) === normalizeName(r.name));
    if (typed) {
      const patch = { mealId, mealKey: r.key, group, name: r.name, ...buy };
      await oneOffs.update(typed.id, patch);
      Object.assign(typed, patch);
    } else if (!have) {
      await oneOffs.create({ name: r.name, checked: false, addedBy: "", createdAt: now.toISOString(), mealId, mealKey: r.key, group, ...buy });
    } else if (have.group !== group || have.name !== r.name || (have.amount ?? null) !== buy.amount || (have.unit ?? null) !== buy.unit) {
      await oneOffs.update(have.id, { group, name: r.name, ...buy });
    }
  }
}

/** Bring every meal and the list in line: upcoming meals, and meals that still have lines (over or deleted). */
export async function syncAllMeals(db: Db, now: Date = new Date(), known: { items?: Item[] } = {}): Promise<{ meals: Meal[]; items: Item[] }> {
  const [meals, oneOffs, items] = await Promise.all([listMeals(db), db.repo<OneOff>(ONE_OFFS).list(), known.items ?? listItems(db)]);
  const ids = new Set([...splitMeals(meals, now).upcoming.map((m) => m.id), ...oneOffs.flatMap((o) => (o.mealId ? [o.mealId] : []))]);
  // Each meal only touches its own lines, so the lists read once stay right for the next meal.
  for (const id of ids) await syncShopping(db, id, now, { oneOffs, meals, items });
  return { meals, items };
}

/** The shopping list, after the meals were brought in line with the pantry and the date. */
export async function loadSyncedSections(db: Db, now: Date = new Date(), known: { items?: Item[] } = {}): Promise<Section[]> {
  // The sync reads the pantry and the meals once and does not change them: reuse them.
  const { meals, items } = await syncAllMeals(db, now, known);
  return loadSections(db, pantryMealNames(meals, items, now), items, pantryMealNeeds(meals, items, now));
}

/** Missing ingredients that wait for "הוספה לרשימה": ticked, not sent yet. Pantry lines are on the list already. */
function pendingRows(meal: Meal, rows: readonly IngredientRow[], items: readonly Item[]): IngredientRow[] {
  const sent = new Set(meal.listed ?? []);
  const pantry = new Map(items.map((i) => [normalizeName(i.name), i]));
  return rows.filter((r) => r.status === "buy" && !sent.has(r.key) && !(pantry.get(r.key) && needsBuying(pantry.get(r.key)!)));
}

/** How many of the meal's ingredients are on the shopping list now (none once the meal is over). */
export function onListCount(meal: Meal, rows: readonly IngredientRow[], now: Date, items: readonly Item[] = []): number {
  return isUpcoming(meal, now) ? rows.filter((r) => r.status === "buy").length - pendingRows(meal, rows, items).length : 0;
}

/** "הוספה לרשימה (3)": the one confirm under the קניות section. */
export function addToListText(n: number): string {
  return `הוספה לרשימה (${n})`;
}

/** "ברשימה (3)": the link to the list once they are sent. */
export function onListLinkText(n: number): string {
  return `ברשימה (${n})`;
}

/** The one confirm: send the ticked, missing ingredients to the shopping list. Returns how many went. */
export async function confirmMealList(db: Db, mealId: string, now: Date = new Date()): Promise<number> {
  const [meal, meals, items] = await Promise.all([getMeal(db, mealId), listMeals(db), listItems(db)]);
  if (!meal || !isUpcoming(meal, now)) return 0;
  const pending = pendingRows(meal, ingredientRows(meal, pantryFor(meal, meals, items, now)), items).map((r) => r.key);
  if (pending.length === 0) return 0;
  await repo(db).mutate(mealId, (m) => ({ listed: [...new Set([...(m.listed ?? []), ...pending])] }));
  await syncAllMeals(db, now);
  return pending.length;
}

export type SaveMealResult = { ok: true; meal: Meal } | { ok: false; errors: MealErrors };

export async function addMeal(db: Db, input: MealInput, now: Date = new Date()): Promise<SaveMealResult> {
  const v = validateMeal(input);
  if (!v.ok) return v;
  const meal = await repo(db).create({ ...v.value, dishes: [], overrides: {}, createdAt: now.toISOString() });
  return { ok: true, meal };
}

export type UpdateMealResult = { ok: true } | { ok: false; errors: MealErrors } | { ok: false; notFound: true };

/** Multiply the typed amounts of every dish by new guests / old guests. */
export function scaleDishes(dishes: readonly Dish[], from: number, to: number): Dish[] {
  return dishes.map((d) => ({ ...d, ingredients: d.ingredients.map((line) => scaleLine(line, from, to)) }));
}

/** `scale`: also multiply the typed amounts by the new guests / old guests. */
export async function updateMeal(db: Db, id: string, input: MealInput, scale = false): Promise<UpdateMealResult> {
  const v = validateMeal(input);
  if (!v.ok) return v;
  const saved = await repo(db).mutate(id, (m) => ({
    ...v.value,
    ...(scale && m.guests !== v.value.guests ? { dishes: scaleDishes(m.dishes, m.guests, v.value.guests) } : {}),
  }));
  if (!saved) return { ok: false, notFound: true };
  await syncAllMeals(db);
  return { ok: true };
}

/** Delete the meal and what it put on the shopping list. */
export async function deleteMeal(db: Db, id: string): Promise<void> {
  await repo(db).delete(id);
  await syncAllMeals(db);
}

export const TRASH = "meals-trash";
/** The undo toast lasts this long; the server allows undo a little longer. */
export const UNDO_SECONDS = 10;
const TRASH_KEEP_MS = 60 * 60 * 1000;

/** What one delete took away: a whole meal, or one dish (with where it sat). */
type TrashRecord = { id: string; by: string; createdAt: string; meal?: Meal; mealId?: string; dish?: Dish; index?: number; listed?: string[] };
export type UndoOffer = { text: string; undoId: string };

async function putInTrash(db: Db, by: string, now: Date, what: Pick<TrashRecord, "meal" | "mealId" | "dish" | "index" | "listed">): Promise<string> {
  const trash = db.repo<TrashRecord>(TRASH);
  // Old records are of no use: clear them here, no extra job.
  for (const old of await trash.list({ where: [{ field: "createdAt", op: "<", value: new Date(now.getTime() - TRASH_KEEP_MS).toISOString() }] })) {
    await trash.delete(old.id);
  }
  return (await trash.create({ by, createdAt: now.toISOString(), ...what })).id;
}

/** One try per record, only by the same person and soon after. The record goes first, so a second tap never restores twice. */
async function takeFromTrash(db: Db, undoId: string, by: string, now: Date): Promise<TrashRecord | undefined> {
  const trash = db.repo<TrashRecord>(TRASH);
  const record = await trash.get(String(undoId));
  if (!record || record.by !== by) return undefined;
  await trash.delete(record.id);
  return now.getTime() - Date.parse(record.createdAt) > (UNDO_SECONDS + 20) * 1000 ? undefined : record;
}

/** Delete the meal (and its shopping lines) and keep it so "ביטול" brings it back. Undefined when it is gone already. */
export async function deleteMealWithUndo(db: Db, id: string, by: string, now: Date = new Date()): Promise<UndoOffer | undefined> {
  const meal = await getMeal(db, id);
  if (!meal) return undefined;
  const undoId = await putInTrash(db, by, now, { meal });
  await deleteMeal(db, id);
  return { text: `נמחקה: ${meal.name}`, undoId };
}

/** Bring a deleted meal back with the same id; its shopping lines come back with the sync. */
export async function undoDeleteMeal(db: Db, undoId: string, by: string, now: Date = new Date()): Promise<boolean> {
  const record = await takeFromTrash(db, undoId, by, now);
  if (!record?.meal) return false;
  const { id, ...rest } = record.meal;
  await repo(db).set(id, rest);
  await syncAllMeals(db, now);
  return true;
}

export type DishResult = { ok: true } | { ok: false; error: string };

/** Add a dish. `ingredients` is free text: one per line or comma separated. */
export async function addDish(db: Db, mealId: string, name: string, ingredients: string): Promise<DishResult> {
  const clean = squash(name);
  if (!clean || clean.length > MAX_NAME_LENGTH) return { ok: false, error: ERRORS.dish };
  const list = parseIngredients(ingredients);
  if (list.length > MAX_INGREDIENTS) return { ok: false, error: ERRORS.ingredients };
  let tooMany = false;
  await repo(db).mutate(mealId, (m) => {
    tooMany = m.dishes.length >= MAX_DISHES;
    return tooMany ? undefined : { dishes: [...m.dishes, { id: randomUUID(), name: clean, ingredients: list }] };
  });
  if (tooMany) return { ok: false, error: ERRORS.dishes };
  await syncAllMeals(db);
  return { ok: true };
}

export async function removeDish(db: Db, mealId: string, dishId: string): Promise<void> {
  await repo(db).mutate(mealId, (m) => ({ dishes: m.dishes.filter((d) => d.id !== dishId) }));
  await syncAllMeals(db);
}

/** Edit a dish in place: a new name and ingredients (same free text as adding). */
export async function updateDish(db: Db, mealId: string, dishId: string, name: string, ingredients: string): Promise<DishResult> {
  const clean = squash(name);
  if (!clean || clean.length > MAX_NAME_LENGTH) return { ok: false, error: ERRORS.dish };
  const list = parseIngredients(ingredients);
  if (list.length > MAX_INGREDIENTS) return { ok: false, error: ERRORS.ingredients };
  await repo(db).mutate(mealId, (m) => ({ dishes: m.dishes.map((d) => (d.id === dishId ? { ...d, name: clean, ingredients: list } : d)) }));
  await syncAllMeals(db);
  return { ok: true };
}

/** Remove a dish and keep it so "ביטול" puts it back where it was. Undefined when the dish is not there. */
export async function removeDishWithUndo(db: Db, mealId: string, dishId: string, by: string, now: Date = new Date()): Promise<UndoOffer | undefined> {
  const meal = await getMeal(db, mealId);
  const index = meal ? meal.dishes.findIndex((d) => d.id === dishId) : -1;
  if (!meal || index < 0) return undefined;
  const dish = meal.dishes[index];
  const undoId = await putInTrash(db, by, now, { mealId, dish, index, listed: meal.listed ?? [] });
  await removeDish(db, mealId, dishId);
  return { text: `הוסרה: ${dish.name}`, undoId };
}

/** Put a removed dish back at its place. False when the meal is gone, the dish is already there, or the undo is too late. */
export async function undoRemoveDish(db: Db, undoId: string, by: string, now: Date = new Date()): Promise<boolean> {
  const record = await takeFromTrash(db, undoId, by, now);
  if (!record?.dish || !record.mealId) return false;
  const { dish, index = 0, listed = [] } = record;
  let put = false;
  await repo(db).mutate(record.mealId, (m) => {
    if (m.dishes.some((d) => d.id === dish.id)) return undefined;
    put = true;
    const dishes = [...m.dishes];
    dishes.splice(Math.min(index, dishes.length), 0, dish);
    // Removing the dish dropped its shopping lines: put them back too.
    return { dishes, listed: [...new Set([...(m.listed ?? []), ...listed])] };
  });
  if (put) await syncAllMeals(db, now);
  return put;
}

/** Flip an ingredient between "יש" and "לקנות" (by its key). */
export async function toggleIngredient(db: Db, mealId: string, key: string, now: Date = new Date()): Promise<void> {
  const [meal, meals, items] = await Promise.all([getMeal(db, mealId), listMeals(db), listItems(db)]);
  if (!meal) return;
  const row = ingredientRows(meal, pantryFor(meal, meals, items, now)).find((r) => r.key === key);
  if (!row) return;
  const status = row.status === "buy" ? "have" : "buy";
  // Unticking takes the line off the list; ticking again makes it a suggestion, not a line.
  await repo(db).mutate(mealId, (m) => ({ overrides: { ...m.overrides, [key]: status }, listed: (m.listed ?? []).filter((k) => k !== key) }));
  await syncAllMeals(db, now);
}

/** Copy the dishes and ingredients of another meal (added after the ones here). Returns how many were copied. */
export async function copyDishes(db: Db, mealId: string, fromId: string): Promise<number> {
  const from = await getMeal(db, fromId);
  if (!from || fromId === mealId) return 0;
  let copied = 0;
  await repo(db).mutate(mealId, (m) => {
    const room = Math.max(0, MAX_DISHES - m.dishes.length);
    const have = new Set(m.dishes.map((d) => squash(d.name)));
    const dishes = scaleDishes(from.dishes, from.guests, m.guests)
      .filter((d) => !have.has(squash(d.name)))
      .slice(0, room).map((d) => ({ ...d, id: randomUUID() }));
    copied = dishes.length;
    return { dishes: [...m.dishes, ...dishes] };
  });
  await syncAllMeals(db);
  return copied;
}

export type MealRow = { id: string; name: string; line: string; chip: string; ready: boolean; cost: string };

/** The ארוחות tab: upcoming then past. */
export async function loadMealList(db: Db, now: Date = new Date()): Promise<{ upcoming: MealRow[]; past: MealRow[] }> {
  const [meals, items] = await Promise.all([listMeals(db), listItems(db)]);
  // A past meal has nothing left to buy, so it gets no chip.
  const row = (m: Meal, isPast: boolean): MealRow => {
    // No tag before any dish: an empty meal is obvious without one.
    const c = isPast || m.dishes.length === 0 ? { text: "", ready: false } : chipText(m, pantryFor(m, meals, items, now));
    return { id: m.id, name: m.name, line: mealLine(m, todayIso(now)), chip: c.text, ready: c.ready, cost: m.cost ? formatShekel(m.cost) : "" };
  };
  const { upcoming, past } = splitMeals(meals, now);
  return { upcoming: upcoming.map((m) => row(m, false)), past: past.map((m) => row(m, true)) };
}

export type MealPage = {
  meal: Meal;
  line: string;
  rows: IngredientRow[];
  onList: number;
  /** Ticked, missing, not sent yet: what "הוספה לרשימה" sends. */
  pending: number;
  /** Other meals with dishes, latest first, to copy from. */
  copyFrom: { id: string; label: string }[];
};

/** Everything the meal page needs, or undefined for an unknown id. */
export async function loadMealPage(db: Db, id: string, now: Date = new Date()): Promise<MealPage | undefined> {
  if (!(await getMeal(db, id))) return undefined;
  // The pantry or the list may have changed since the last meal action.
  await syncAllMeals(db, now);
  const [meal, items, all] = await Promise.all([getMeal(db, id), listItems(db), listMeals(db)]);
  const copyFrom = all
    .filter((m) => m.id !== id && m.dishes.length > 0)
    .sort((a, b) => byTime(b, a))
    .map((m) => ({ id: m.id, label: `${m.name} · ${formatDate(m.date)}` }));
  const rows = ingredientRows(meal!, pantryFor(meal!, all, items, now));
  const pending = isUpcoming(meal!, now) ? pendingRows(meal!, rows, items).length : 0;
  return { meal: meal!, line: mealLine(meal!, todayIso(now)), rows, onList: onListCount(meal!, rows, now, items), pending, copyFrom };
}
