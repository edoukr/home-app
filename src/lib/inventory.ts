import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { parseAmountToAgorot } from "@/lib/expenses";
import { DEFAULT_UNIT, formatAmount, formatQuantity, isUnit, round2, stepFor, type Unit } from "@/lib/units";
import { DEFAULT_SOON_DAYS, deleteUses, loadRates, logUse, runsOutSoon, type Rates } from "@/lib/inventory-usage";
import { loadSettings } from "@/lib/settings";

export const PLACES = ["מזווה", "מקרר", "מקפיא", "ניקיון", "אמבטיה", "אחר"] as const;
export type Place = (typeof PLACES)[number];

/** Kinds of items, in the order we walk the supermarket. */
export const CATEGORIES = [
  "פירות וירקות",
  "לחם ומאפים",
  "מוצרי חלב וביצים",
  "בשר ודגים",
  "קפואים",
  "יבשים (אורז, פסטה, קטניות)",
  "אפייה",
  "שימורים",
  "רטבים וממרחים",
  "שמנים וחומץ",
  "תבלינים",
  "קפה ותה",
  "חטיפים ומתוקים",
  "משקאות",
  "אלכוהול",
  "ניקיון",
  "היגיינה",
  "אחר",
] as const;
export type Category = (typeof CATEGORIES)[number];
/** Items saved before categories existed read as this. */
export const DEFAULT_CATEGORY: Category = "אחר";

export const MAX_NAME_LENGTH = 80;
export const MAX_STORE_LENGTH = 80;
export const MAX_QUANTITY = 9999;
export const DEFAULT_WANT = 1;

const COLLECTION = "inventory";

export type Item = {
  id: string;
  name: string;
  place: Place;
  category: Category;
  /** How many we have. */
  amount: number;
  /** What we count in. Items saved before units existed are יח׳. */
  unit: Unit;
  /** How many we want at home. Below this it goes on the shopping list. */
  want: number;
  /** Where to buy ("" when not set). */
  store: string;
  /** Integer agorot, or null when not set. */
  price: number | null;
  createdAt: string;
};

export type ItemInput = {
  name?: string;
  place?: string;
  category?: string;
  amount?: string;
  unit?: string;
  want?: string;
  store?: string;
  price?: string;
};

export type ItemField = keyof ItemInput;
export type ItemErrors = Partial<Record<ItemField, string>>;
export type ValidItem = Omit<Item, "id" | "createdAt">;
export type ItemValidation = { ok: true; value: ValidItem } | { ok: false; errors: ItemErrors };

export const ERRORS = {
  name: `צריך שם (עד ${MAX_NAME_LENGTH} תווים)`,
  place: "צריך לבחור מקום",
  category: "צריך לבחור קטגוריה",
  unit: "צריך לבחור יחידה",
  amount: `הכמות היא מספר בין 0 ל-${MAX_QUANTITY}, עד שתי ספרות אחרי הנקודה`,
  want: `מספר בין 0 ל-${MAX_QUANTITY}, עד שתי ספרות אחרי הנקודה`,
  store: `המקום לקנייה ארוך מדי (עד ${MAX_STORE_LENGTH} תווים)`,
  price: "המחיר צריך להיות גדול מאפס, עד שתי ספרות אחרי הנקודה",
} as const;

export function isPlace(value: string): value is Place {
  return (PLACES as readonly string[]).includes(value);
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** "3" -> 3, "1.5" or "0,5" -> 1.5. undefined unless 0-9999 with up to 2 decimals. */
export function parseQuantity(raw: string): number | undefined {
  const text = raw.trim();
  if (!/^\d{1,4}([.,]\d{1,2})?$/.test(text)) return undefined;
  const n = Number(text.replace(",", "."));
  return n > MAX_QUANTITY ? undefined : n;
}

export function validateItem(input: ItemInput): ItemValidation {
  const errors: ItemErrors = {};

  const name = (input.name ?? "").trim();
  if (!name || name.length > MAX_NAME_LENGTH) errors.name = ERRORS.name;

  const place = (input.place ?? "").trim();
  if (!isPlace(place)) errors.place = ERRORS.place;

  const category = (input.category ?? "").trim();
  if (!isCategory(category)) errors.category = ERRORS.category;

  const unitRaw = (input.unit ?? "").trim();
  const unit = unitRaw === "" ? DEFAULT_UNIT : unitRaw;
  if (!isUnit(unit)) errors.unit = ERRORS.unit;

  const amount = parseQuantity(input.amount ?? "");
  if (amount === undefined) errors.amount = ERRORS.amount;

  const wantRaw = (input.want ?? "").trim();
  const want = wantRaw === "" ? DEFAULT_WANT : parseQuantity(wantRaw);
  if (want === undefined) errors.want = ERRORS.want;

  const store = (input.store ?? "").trim();
  if (store.length > MAX_STORE_LENGTH) errors.store = ERRORS.store;

  const priceRaw = (input.price ?? "").trim();
  const price = priceRaw === "" ? null : (parseAmountToAgorot(priceRaw) ?? undefined);
  if (price === undefined) errors.price = ERRORS.price;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { name, place: place as Place, category: category as Category, amount: amount!, unit: unit as Unit, want: want!, store, price: price! },
  };
}

/** Below what we want at home: goes on the shopping list. */
export function isLow(item: Pick<Item, "amount" | "want">): boolean {
  return item.amount < item.want;
}

/** How many to buy to get back to what we want. */
export function toBuy(item: Pick<Item, "amount" | "want">): number {
  return Math.max(0, round2(item.want - item.amount));
}

const byName = (a: Item, b: Item) => a.name.localeCompare(b.name, "he") || a.id.localeCompare(b.id);
const categoryOrder = (c: Category) => CATEGORIES.indexOf(c);

/** Goes on the shopping list: below what we want, or runs out soon. */
export function needsBuying(item: Item, rates: Rates = {}, soonDays: number = DEFAULT_SOON_DAYS): boolean {
  return isLow(item) || runsOutSoon(item, rates[item.id], soonDays);
}

/** Items to buy, in supermarket order (category, then name). */
export function lowItems(items: readonly Item[], rates: Rates = {}, soonDays: number = DEFAULT_SOON_DAYS): Item[] {
  return items
    .filter((i) => needsBuying(i, rates, soonDays))
    .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || byName(a, b));
}

export type PlaceGroup = { place: Place; items: Item[] };

/** Items by place, in the fixed place order, sorted by name. Empty places are left out. */
export function groupByPlace(items: readonly Item[]): PlaceGroup[] {
  return PLACES.map((place) => ({ place, items: items.filter((i) => i.place === place).sort(byName) })).filter(
    (g) => g.items.length > 0,
  );
}

export type CategoryGroup = { category: Category; items: Item[] };

/** Items by category, in supermarket order, sorted by name. Empty categories are left out. */
export function groupByCategory(items: readonly Item[]): CategoryGroup[] {
  return CATEGORIES.map((category) => ({ category, items: items.filter((i) => i.category === category).sort(byName) })).filter(
    (g) => g.items.length > 0,
  );
}

/** "דבר אחד לקנות", "3 דברים לקנות", "הכול במלאי". */
export function lowCountText(count: number): string {
  if (count === 0) return "הכול במלאי";
  if (count === 1) return "דבר אחד לקנות";
  return `${count} דברים לקנות`;
}

/** One shopping line: "חלב ×2 · שופרסל · ₪7.90", "קמח 2 ק״ג" (no "×1" for יח׳). */
export function shoppingLine(item: Item): string {
  const n = Math.max(stepFor(item.unit), toBuy(item));
  let label = item.name;
  if (item.unit !== DEFAULT_UNIT) label = `${item.name} ${formatAmount(n, item.unit)}`;
  else if (n > 1) label = `${item.name} ×${formatQuantity(n)}`;
  return [label, item.store, item.price === null ? "" : formatShekel(item.price)].filter(Boolean).join(" · ");
}

/** Items to buy, grouped by category in supermarket order. */
export function shoppingGroups(items: readonly Item[], rates: Rates = {}, soonDays: number = DEFAULT_SOON_DAYS): CategoryGroup[] {
  return groupByCategory(lowItems(items, rates, soonDays));
}

/** Plain text for copying, with a header per category. Empty string when nothing is low. */
export function shoppingListText(items: readonly Item[], rates: Rates = {}, soonDays: number = DEFAULT_SOON_DAYS): string {
  const groups = shoppingGroups(items, rates, soonDays);
  if (groups.length === 0) return "";
  return ["רשימת קניות", ...groups.flatMap((g) => ["", g.category, ...g.items.map((i) => `- ${shoppingLine(i)}`)])].join("\n");
}

export type ViewMode = "category" | "place";
export const VIEW_COOKIE = "inventory-view";

/** Cookie value to view mode. Anything unknown is "category". */
export function parseViewMode(value: string | undefined): ViewMode {
  return value === "place" ? "place" : "category";
}

/** Amount after a +/- tap of `delta` (already a whole step). Never below 0 or above the maximum. */
export function stepAmount(amount: number, delta: number): number {
  return round2(Math.min(MAX_QUANTITY, Math.max(0, amount + delta)));
}

/** Price for the edit form: 790 -> "7.9", null -> "". */
export function priceInputText(price: number | null): string {
  return price === null ? "" : String(price / 100);
}

function repo(db: Db) {
  return db.repo<Item>(COLLECTION);
}

/** Items saved before "want" existed have "lowAt"; treat it as what we want. */
type StoredItem = Omit<Item, "want" | "unit" | "category"> & { want?: number; lowAt?: number; unit?: Unit; category?: Category };

export function fromStored(s: StoredItem): Item {
  const { lowAt, want, unit, category, ...rest } = s;
  return { ...rest, category: category ?? DEFAULT_CATEGORY, unit: unit ?? DEFAULT_UNIT, want: want ?? lowAt ?? DEFAULT_WANT };
}

export async function listItems(db: Db): Promise<Item[]> {
  return (await db.repo<StoredItem>(COLLECTION).list()).map(fromStored);
}

export async function getItem(db: Db, id: string): Promise<Item | undefined> {
  const s = await db.repo<StoredItem>(COLLECTION).get(id);
  return s && fromStored(s);
}

export type AddItemResult = { ok: true; item: Item } | { ok: false; errors: ItemErrors };

export async function addItem(db: Db, input: ItemInput, now: Date = new Date()): Promise<AddItemResult> {
  const result = validateItem(input);
  if (!result.ok) return result;
  const item = await repo(db).create({ ...result.value, createdAt: now.toISOString() });
  return { ok: true, item };
}

export type SaveItemResult = { ok: true } | { ok: false; notFound: true } | { ok: false; errors: ItemErrors };

export async function updateItem(db: Db, id: string, input: ItemInput): Promise<SaveItemResult> {
  if (!(await repo(db).get(id))) return { ok: false, notFound: true };
  const result = validateItem(input);
  if (!result.ok) return result;
  await repo(db).update(id, result.value);
  return { ok: true };
}

/** The − / + buttons: `direction` is -1 or 1, the size is one step of the item's unit. Does nothing for an unknown item. */
export async function adjustAmount(db: Db, id: string, direction: number, now: Date = new Date()): Promise<void> {
  const item = await getItem(db, id);
  if (!item) return;
  const delta = direction * stepFor(item.unit);
  await repo(db).update(id, { amount: stepAmount(item.amount, delta) });
  if (delta < 0) await logUse(db, id, now);
}

export async function deleteItem(db: Db, id: string): Promise<void> {
  await repo(db).delete(id);
  await deleteUses(db, id);
}

export async function countLow(db: Db, now: Date = new Date()): Promise<number> {
  const settings = await loadSettings(db);
  const [items, rates] = await Promise.all([listItems(db), loadRates(db, now, settings.windowDays)]);
  return lowItems(items, rates, settings.soonDays).length;
}
