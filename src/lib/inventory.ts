import type { Db } from "@/lib/db";
import { compareNames } from "@/lib/name-order";
import { parseAmountToAgorot } from "@/lib/expenses";
import { DEFAULT_UNIT, formatAmountWithUnit, formatQuantity, isUnit, round2, stepFor, type Unit } from "@/lib/units";
import { itemChanges, itemEntity, itemSnapshot, log, logTap, type ItemFields } from "@/lib/audit-inventory";
import { listStores, storeLabel } from "@/lib/stores";
import { findDuplicate, normalizeName, suggestPlace } from "@/lib/inventory-add";
import { guessCategory } from "@/lib/inventory-category";import { DAY_MS, daysLeft, daysLeftText, deleteUses, logOutUse, logUse, removeOutUse, runsOutSoon, USES_COLLECTION, type Rates, type Use } from "@/lib/inventory-usage";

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
export const MAX_NOTE_LENGTH = 60;
export const MAX_QUANTITY = 9999;
export const DEFAULT_WANT = 1;

/** "לא צריך" hides a suggestion for this many days. */
export const SUGGESTION_HIDE_DAYS = 7;

/** For items we do not count: have it, running out soon, out. */
export const STOCK_STATES = ["have", "soon", "out"] as const;
export type StockState = (typeof STOCK_STATES)[number];
export const STATE_LABELS: Record<StockState, string> = { have: "יש", soon: "נגמר בקרוב", out: "נגמר" };

/** Weighed or poured by the 100: we do not count these by default. */
export const COUNTED_UNITS: readonly Unit[] = ["יח׳", "ליטר", "ק״ג"];

/** Whether new items in this unit are counted by default. */
export function defaultCounted(unit: Unit): boolean {
  return COUNTED_UNITS.includes(unit);
}

export function isStockState(value: string): value is StockState {
  return (STOCK_STATES as readonly string[]).includes(value);
}

export const COLLECTION = "inventory";

export type Item = {
  id: string;
  name: string;
  place: Place;
  category: Category;
  /** How many we have. */
  amount: number;
  /** What we count in. Items saved before units existed are יח׳. */
  unit: Unit;
  /** "משלימים עד": how many we buy up to. */
  want: number;
  /** "צריך": below this it goes on the shopping list. Items saved before this read as `want`. */
  min: number;
  /** Do we count it? Not counted items only have a `state`. Items saved before this are counted. */
  counted: boolean;
  /** For items we do not count. Counted items keep "have". */
  state: StockState;
  /** Manual "צריך לקנות": on the list whatever the amount is. */
  needNow: boolean;
  /** Taken off the list by hand ("צריך לקנות" unticked) while low. Cleared when the amount or state changes. */
  offList: boolean;
  /** A dismissed "אולי נגמר?" suggestion stays hidden until this time (ISO), or null. */
  hiddenUntil: string | null;
  /** The store we buy it at (id in `stores`), "" when not set. See `effectiveStore` in stores.ts. */
  storeId: string;
  /** Old free-text store. Not edited any more: matched to a store by name, else shown as a note. */
  store: string;
  /** Integer agorot, or null when not set. */
  price: number | null;
  /** Brand, "3%", ... "" when not set. */
  note: string;
  /** Ticked in the cart on the shopping list. Shared by both phones. */
  checked: boolean;
  /** First name of who put it on the list, "" when unknown. */
  addedBy: string;
  createdAt: string;
};

export type ItemInput = {
  name?: string;
  place?: string;
  category?: string;
  amount?: string;
  unit?: string;
  want?: string;
  /** "צריך". Empty is the same as `want`. */
  min?: string;
  /** "yes" or "no". Empty follows the unit. */
  counted?: string;
  storeId?: string;
  price?: string;
  note?: string;
};

export type ItemField = keyof ItemInput;
export type ItemErrors = Partial<Record<ItemField, string>>;
/** What the form edits. State, need-now and hiding are changed by the row buttons. */
export type ValidItem = Omit<Item, "id" | "createdAt" | "state" | "needNow" | "offList" | "hiddenUntil" | "store" | "checked" | "addedBy">;
export type ItemValidation = { ok: true; value: ValidItem } | { ok: false; errors: ItemErrors };

export const ERRORS = {
  name: `צריך שם (עד ${MAX_NAME_LENGTH} תווים)`,
  place: "צריך לבחור מקום",
  category: "צריך לבחור קטגוריה",
  unit: "צריך לבחור יחידה",
  amount: `הכמות היא מספר בין 0 ל-${MAX_QUANTITY}, עד שתי ספרות אחרי הנקודה`,
  want: `מספר בין 0 ל-${MAX_QUANTITY}, עד שתי ספרות אחרי הנקודה`,
  min: `מספר בין 0 ל-${MAX_QUANTITY}, לא יותר מ״משלימים עד״`,
  counted: "צריך לבחור אם לספור כמויות",
  note: `ההערה ארוכה מדי (עד ${MAX_NOTE_LENGTH} תווים)`,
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

  const countedRaw = (input.counted ?? "").trim();
  if (countedRaw !== "" && countedRaw !== "yes" && countedRaw !== "no") errors.counted = ERRORS.counted;
  const counted = countedRaw === "yes" || (countedRaw !== "no" && (!isUnit(unit) || defaultCounted(unit)));

  // Not counted items have no amounts: ignore what was typed.
  const amount = counted ? parseQuantity(input.amount ?? "") : 0;
  if (amount === undefined) errors.amount = ERRORS.amount;

  const wantRaw = (input.want ?? "").trim();
  const want = !counted || wantRaw === "" ? DEFAULT_WANT : parseQuantity(wantRaw);
  if (want === undefined) errors.want = ERRORS.want;

  const minRaw = (input.min ?? "").trim();
  const min = !counted || minRaw === "" ? want : parseQuantity(minRaw);
  // Empty follows "משלימים עד", so only a typed value can be wrong.
  if (min !== want && (min === undefined || (want !== undefined && min > want))) errors.min = ERRORS.min;

  const storeId = (input.storeId ?? "").trim();

  const priceRaw = (input.price ?? "").trim();
  const price = priceRaw === "" ? null : (parseAmountToAgorot(priceRaw) ?? undefined);
  if (price === undefined) errors.price = ERRORS.price;

  const note = (input.note ?? "").trim();
  if (note.length > MAX_NOTE_LENGTH) errors.note = ERRORS.note;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return {
    ok: true,
    value: { name, place: place as Place, category: category as Category, amount: amount!, unit: unit as Unit, want: want!, min: min!, counted, storeId, price: price!, note },
  };
}

/** Counted and below "צריך". */
export function isLow(item: Pick<Item, "amount" | "min">): boolean {
  return item.amount < item.min;
}

/** How many to buy to get back to what we want. */
export function toBuy(item: Pick<Item, "amount" | "want">): number {
  return Math.max(0, round2(item.want - item.amount));
}

const byName = (a: Item, b: Item) => compareNames(a.name, b.name) || a.id.localeCompare(b.id);
const categoryOrder = (c: Category) => CATEGORIES.indexOf(c);

/** On the list: marked by hand, or counted and below "צריך", or not counted and not "יש". Not when taken off by hand. */
export function needsBuying(item: Item): boolean {
  if (item.needNow) return true;
  if (item.offList) return false;
  return item.counted ? isLow(item) : item.state !== "have";
}

/** How much to buy on the list and in "קניתי": what is missing (#1769). A whole unit at least for יח׳; one step when nothing is missing. */
export function buyAmount(item: Pick<Item, "amount" | "want" | "unit">): number {
  const missing = toBuy(item);
  if (missing <= 0) return stepFor(item.unit);
  return item.unit === DEFAULT_UNIT ? Math.max(1, missing) : missing;
}

/** No-break spaces keep "לקנות 1 ק״ג" on one line. */
const keep = (text: string) => text.replace(/ /g, " ");

/** Why a counted item is on the list: "לקנות 1". Empty when it is not on the list. */
export function missingText(item: Item): string {
  if (!item.counted || !needsBuying(item)) return "";
  return keep(`לקנות ${formatAmountWithUnit(buyAmount(item), item.unit)}`);
}

/** The small line under the name: place, on the list ("ברשימה · לקנות 2") or what we need ("צריך 2"), and how fast it runs out. */
export function subText(item: Item, rate: number | undefined): string {
  const parts: string[] = [item.place];
  if (needsBuying(item)) {
    parts.push("ברשימה");
    const missing = missingText(item);
    if (missing) parts.push(missing);
  } else if (item.counted) {
    parts.push(keep(`צריך ${formatAmountWithUnit(item.min, item.unit)}`));
  }
  if (item.counted && rate !== undefined) parts.push(daysLeftText(daysLeft(item, rate)));
  return parts.join(" · ");
}

/** Audit text: "6 יח׳ · צריך 1 יח׳" for counted items (same words as the item page), the state for the rest. */
export function chipText(item: Item): string {
  if (!item.counted) return STATE_LABELS[item.state];
  return `${formatAmountWithUnit(item.amount, item.unit)} · צריך ${formatAmountWithUnit(item.min, item.unit)}`;
}

/** The row chip: "3" or "250 גרם" for items we count, the state for the rest. */
export function rowChipText(item: Item): string {
  if (!item.counted) return STATE_LABELS[item.state];
  return formatAmountWithUnit(item.amount, item.unit);
}

/** Paint of the row chip: rose when on the shopping list; items we do not count show their state (יש sage, נגמר בקרוב ochre). */
export type ChipTone = "plain" | "have" | "soon" | "list";
export function chipTone(item: Item): ChipTone {
  if (needsBuying(item)) return "list";
  if (!item.counted) return item.state === "have" ? "have" : "soon";
  return "plain";
}

/** Low by its own amount or state, whatever the list says: counted and below "צריך", or not counted and not "יש". */
export function chipLow(item: Item): boolean {
  return item.counted ? isLow(item) : item.state !== "have";
}

/** Items to buy, in supermarket order (category, then name). */
export function lowItems(items: readonly Item[]): Item[] {
  return items
    .filter(needsBuying)
    .sort((a, b) => categoryOrder(a.category) - categoryOrder(b.category) || byName(a, b));
}

export type CategoryGroup = { category: Category; items: Item[] };

/** Items by category, in supermarket order, sorted by name. Empty categories are left out. */
export function groupByCategory(items: readonly Item[]): CategoryGroup[] {
  return CATEGORIES.map((category) => ({ category, items: items.filter((i) => i.category === category).sort(byName) })).filter(
    (g) => g.items.length > 0,
  );
}

/** "אולי נגמר?": counted items that run out within `soonDays`, not on the list and not dismissed. Soonest first. */
export function suggestions(items: readonly Item[], rates: Rates, soonDays: number, now: Date): Item[] {
  const t = now.getTime();
  return items
    .filter((i) => i.counted && !needsBuying(i) && runsOutSoon(i, rates[i.id], soonDays) && (i.hiddenUntil === null || Date.parse(i.hiddenUntil) <= t))
    .sort((a, b) => daysLeft(a, rates[a.id]) - daysLeft(b, rates[b.id]) || byName(a, b));
}

/** Shown on the home tile instead of "all in stock" when nothing is tracked yet. */
export const EMPTY_PANTRY_TEXT = "להוסיף מה יש במטבח";

/** Empty shopping list: the pantry has items (all in stock) or has none (nothing is known). */
export function emptyListText(pantryCount: number): { title: string; hint: string } {
  return pantryCount === 0
    ? { title: "המלאי ריק", hint: "מוסיפים פריטים כדי שנדע מה חסר." }
    : { title: "אין מה לקנות", hint: "" };
}

/** "דבר אחד לקנות", "3 דברים לקנות", "הכול במלאי". */
export function lowCountText(count: number): string {
  if (count === 0) return "הכול במלאי";
  if (count === 1) return "דבר אחד לקנות";
  return `${count} דברים לקנות`;
}

export type ViewMode = "category" | "store";
export const VIEW_COOKIE = "inventory-view";

/** Cookie value to view mode. Anything unknown (also the old "place") is "category". */
export function parseViewMode(value: string | undefined): ViewMode {
  return value === "store" ? "store" : "category";
}

/** The list's three modes: "מה יש" (check), "ספירה" (type what we have), "קניתי" (add what was bought). */
export type ListMode = "view" | "count" | "bought";

/** `?mode=` to list mode. Anything unknown is "view". */
export function parseListMode(value: string | undefined): ListMode {
  return value === "count" || value === "bought" ? value : "view";
}

/** Price for the edit form: 790 -> "7.9", null -> "". */
export function priceInputText(price: number | null): string {
  return price === null ? "" : String(price / 100);
}

/** Items saved before "want", units, categories, counting and need-now existed read with defaults. */
type StoredItem = Omit<Item, "want" | "min" | "unit" | "category" | "counted" | "state" | "needNow" | "offList" | "hiddenUntil" | "storeId" | "note" | "checked" | "addedBy"> & {
  storeId?: string;
  note?: string;
  checked?: boolean;
  addedBy?: string;
  want?: number;
  min?: number;
  offList?: boolean;
  lowAt?: number;
  unit?: Unit;
  category?: Category;
  counted?: boolean;
  state?: StockState;
  needNow?: boolean;
  hiddenUntil?: string | null;
  /**
   * ISO time of the latest use.
   * "" = known: never used. null (or missing) = not known yet: ניהול reads the uses once and fills it.
   * Never write undefined: Firestore drops it, so the field would keep its old value.
   */
  lastUseAt?: string | null;
  /** Recent "+" taps a "−" can take back without counting as use. `at` is the latest "+" or "−". */
  upCredit?: { at: string; amount: number } | null;
};

export function fromStored(s: StoredItem): Item {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { lowAt, want, min, unit, category, counted, state, needNow, offList, hiddenUntil, storeId, note, checked, addedBy, lastUseAt, upCredit, ...rest } = s;
  const target = want ?? lowAt ?? DEFAULT_WANT;
  return {
    ...rest,
    category: category ?? DEFAULT_CATEGORY,
    unit: unit ?? DEFAULT_UNIT,
    want: target,
    min: min ?? target,
    counted: counted ?? true,
    state: state ?? "have",
    needNow: needNow ?? false,
    offList: offList ?? false,
    hiddenUntil: hiddenUntil ?? null,
    storeId: storeId ?? "",
    note: note ?? "",
    checked: checked ?? false,
    addedBy: addedBy ?? "",
  };
}

function stored(db: Db) {
  return db.repo<StoredItem>(COLLECTION);
}

export async function listItems(db: Db): Promise<Item[]> {
  return (await stored(db).list()).map(fromStored);
}

/** Items with the time of their latest use. `lastUseAt` is null when not known yet, "" when never used. */
export async function listItemsWithLastUse(db: Db): Promise<{ item: Item; lastUseAt: string | null }[]> {
  return (await stored(db).list()).map((s) => ({ item: fromStored(s), lastUseAt: s.lastUseAt ?? null }));
}

/** Remember the latest use of an item ("" for none, null for unknown), so lists do not read the uses. */
export async function setLastUse(db: Db, id: string, lastUseAt: string | null): Promise<void> {
  await stored(db).mutate(id, () => ({ lastUseAt }));
}

export async function getItem(db: Db, id: string): Promise<Item | undefined> {
  const s = await stored(db).get(id);
  return s && fromStored(s);
}

export type AddItemResult = { ok: true; item: Item } | { ok: false; errors: ItemErrors };

export async function addItem(db: Db, input: ItemInput, now: Date = new Date(), addedBy = "", actor = ""): Promise<AddItemResult> {
  const result = validateItem(input);
  if (!result.ok) return result;
  const created = await stored(db).create({ ...result.value, store: "", state: "have", needNow: false, offList: false, hiddenUntil: null, checked: false, addedBy, createdAt: now.toISOString() });
  const item = fromStored(created);
  await log(db, actor, "add", itemEntity(item), [], now);
  return { ok: true, item };
}

export type SaveItemResult = { ok: true } | { ok: false; notFound: true } | { ok: false; errors: ItemErrors };

export async function updateItem(db: Db, id: string, input: ItemInput, actor = "", now: Date = new Date()): Promise<SaveItemResult> {
  const before = await getItem(db, id);
  if (!before) return { ok: false, notFound: true };
  const result = validateItem(input);
  if (!result.ok) return result;
  // Not counted: keep the amounts we had, in case counting is turned back on.
  const patch: Partial<ValidItem> & { offList?: boolean } = { ...result.value };
  if (!patch.counted) {
    delete patch.amount;
    delete patch.want;
    delete patch.min;
  }
  // New amounts (or counting turned on/off): the list decides again. Uncounted edits keep it.
  const amountsChanged = patch.counted ? patch.amount !== before.amount || patch.min !== before.min : false;
  if (amountsChanged || patch.counted !== before.counted) patch.offList = false;
  // The amount went up to "צריך" or more: we have it, so it leaves the list.
  const restocked = patch.counted && before.counted && patch.amount! > before.amount && patch.amount! >= patch.min!;
  await stored(db).update(id, restocked ? { ...patch, needNow: false } : patch);
  if (actor) {
    const stores = await listStores(db);
    const after = { ...before, ...patch };
    const fields = (i: Item): ItemFields => ({ ...i, store: storeLabel(i, stores) });
    const changes = itemChanges(fields(before), fields(after));
    if (changes.length > 0) await log(db, actor, "edit", itemEntity(after), changes, now);
  }
  return { ok: true };
}

/** Apply a change to one item atomically. `change` gets the item as we read it and returns the patch, or undefined. Gives the item before and after. */
async function mutateItem(
  db: Db,
  id: string,
  change: (item: Item) => Partial<Omit<StoredItem, "id">> | undefined,
): Promise<{ before: Item; after: Item } | undefined> {
  let before: Item | undefined;
  const after = await stored(db).mutate(id, (s) => change((before = fromStored(s))));
  return after && { before: before!, after: fromStored(after) };
}

/** A "−" within this long of a "+" on the same item takes the "+" back: it is a correction, not use. */
export const CORRECTION_MS = 60_000;

/** The amount line in "ספירה": what we have now. A smaller amount logs a use, unless it only takes back a "+" from the last minute. Clears "taken off the list". */
export async function setAmount(db: Db, id: string, amount: number, now: Date = new Date(), actor = ""): Promise<void> {
  const value = round2(Math.min(MAX_QUANTITY, Math.max(0, amount)));
  let before: Item | undefined;
  let counts = false;
  const after = await stored(db).mutate(id, (s) => {
    const item = fromStored(s);
    if (!item.counted || value === item.amount) return undefined;
    before = item;
    const fresh = s.upCredit && now.getTime() - Date.parse(s.upCredit.at) <= CORRECTION_MS ? s.upCredit.amount : 0;
    const patch: Partial<Omit<StoredItem, "id">> = { amount: value, offList: false, ...(value > item.amount && value >= item.min ? { needNow: false } : {}) };
    if (value > item.amount) {
      patch.upCredit = { at: now.toISOString(), amount: round2(fresh + value - item.amount) };
    } else {
      const drop = item.amount - value;
      counts = drop > fresh;
      patch.upCredit = { at: now.toISOString(), amount: round2(Math.max(0, fresh - drop)) };
    }
    return patch;
  });
  if (!after || !before) return;
  await logTap(db, actor, itemEntity(fromStored(after)), "have", before.amount, value, now);
  if (counts) {
    await logUse(db, id, now);
    await setLastUse(db, id, now.toISOString());
  }
}

/** יש / נגמר בקרוב / נגמר of an item we do not count. Going back to "יש" is a restock; "נגמר" teaches the rate. */
export async function setState(db: Db, id: string, state: StockState, actor = "", now: Date = new Date()): Promise<void> {
  const result = await mutateItem(db, id, (item) => (item.counted || item.state === state ? undefined : { state, offList: false, ...(state === "have" ? { needNow: false } : {}) }));
  if (!result || result.after.state === result.before.state) return;
  const change = { field: "state", from: STATE_LABELS[result.before.state], to: STATE_LABELS[result.after.state] };
  await log(db, actor, state === "have" ? "restock" : "low", itemEntity(result.after), [change], now);
  if (state === "out") {
    await logOutUse(db, id, now, !needsBuying(result.before));
    await setLastUse(db, id, now.toISOString());
  } else if (result.before.state === "out") {
    await removeOutUse(db, id);
    await setLastUse(db, id, null);
  }
}

/** The "צריך לקנות" tick in the row menu. On: on the list (remembers who). Off: off the list, also when it is low, until its amount changes. */
export async function setOnList(db: Db, id: string, on: boolean, by = "", actor = "", now: Date = new Date()): Promise<void> {
  const result = await mutateItem(db, id, (item) => {
    if (needsBuying(item) === on) return undefined;
    return on ? { needNow: true, offList: false, addedBy: by, checked: false } : { needNow: false, offList: true, checked: false };
  });
  if (result && needsBuying(result.before) !== needsBuying(result.after)) await log(db, actor, on ? "list" : "unlist", itemEntity(result.after), [], now);
}

export const BOUGHT_UNDO = "inventory-bought";
const BOUGHT_KEEP_MS = 60 * 60 * 1000;
type StockValues = Pick<Item, "amount" | "state" | "needNow" | "offList" | "checked">;
type BoughtRecord = { id: string; by: string; createdAt: string; items: { id: string; before: StockValues; after: StockValues }[]; created?: { id: string; amount: number }[] };
const stockValues = (i: StockValues): StockValues => ({ amount: i.amount, state: i.state, needNow: i.needNow, offList: i.offList, checked: i.checked });
const sameValues = (a: StockValues, b: StockValues) => (Object.keys(a) as (keyof StockValues)[]).every((k) => a[k] === b[k]);

/** One line of "קניתי": the item and how much was bought (text as typed; ignored for items we do not count). */
export type BoughtLine = {
  id: string;
  qty: string;
  /** Set for a name that is not in the pantry yet: the line becomes a new counted item. */
  name?: string;
};
export type BoughtResult = { ok: true; count: number; undoId: string } | { ok: false; badId: string };
export const QTY_ERROR = `כמות בין 0 ל-${MAX_QUANTITY}`;
export const QTY_DECIMALS_ERROR = "עד שתי ספרות אחרי הנקודה";

/** Why a typed quantity is refused: too many decimals names that rule, anything else the range. */
export function quantityError(raw: string): string {
  return /^\d{1,4}[.,]\d{3,}$/.test(raw.trim()) ? QTY_DECIMALS_ERROR : QTY_ERROR;
}

/** "5 פריטים עודכנו במלאי" / "פריט אחד עודכן במלאי". */
export function boughtText(count: number): string {
  return count === 1 ? "פריט אחד עודכן במלאי" : `${count} פריטים עודכנו במלאי`;
}

/**
 * "עדכון המלאי" in קניתי: adds what was bought to what we have (items we do not count become "יש"),
 * and takes the items off the list. Nothing is saved when one amount is not a number. Keeps what the undo needs.
 */
export async function addBought(db: Db, lines: readonly BoughtLine[], by: string, actor = "", now: Date = new Date()): Promise<BoughtResult> {
  const all = await listItems(db);
  const items = new Map(all.map((i) => [i.id, i]));
  const wanted: { id: string; qty: number }[] = [];
  const fresh: { name: string; qty: number }[] = [];
  for (const line of lines) {
    let item = items.get(line.id);
    if (!item && line.name !== undefined) {
      // A name that is in the pantry by now is just bought; any other becomes a new item.
      item = findDuplicate(all, line.name);
      if (!item) {
        const qty = parseQuantity(line.qty);
        if (qty === undefined) return { ok: false, badId: line.id };
        if (!fresh.some((f) => normalizeName(f.name) === normalizeName(line.name!))) fresh.push({ name: line.name, qty });
        continue;
      }
    }
    if (!item || wanted.some((w) => w.id === item.id)) continue;
    const qty = item.counted ? parseQuantity(line.qty) : 0;
    if (qty === undefined) return { ok: false, badId: line.id };
    wanted.push({ id: item.id, qty });
  }
  const record: Omit<BoughtRecord, "id"> = { by, createdAt: now.toISOString(), items: [], created: [] };
  for (const f of fresh) {
    const category = guessCategory(f.name) ?? DEFAULT_CATEGORY;
    const added = await addItem(db, { name: f.name, category, place: suggestPlace(category, null), amount: String(f.qty), want: "1", counted: "yes" }, now, by, actor);
    if (added.ok) record.created!.push({ id: added.item.id, amount: added.item.amount });
  }
  for (const { id, qty } of wanted) {
    const result = await mutateItem(db, id, (item) => ({
      ...(item.counted ? { amount: round2(Math.min(MAX_QUANTITY, item.amount + qty)) } : { state: "have" as const }),
      needNow: false,
      offList: false,
      checked: false,
    }));
    if (!result) continue;
    const { before, after } = result;
    record.items.push({ id, before: stockValues(before), after: stockValues(after) });
    const change = before.counted
      ? { field: "have", from: formatQuantity(before.amount), to: formatQuantity(after.amount) }
      : { field: "state", from: STATE_LABELS[before.state], to: STATE_LABELS.have };
    await log(db, actor, "restock", itemEntity(after), change.from === change.to ? [] : [change], now);
  }
  const count = record.items.length + record.created!.length;
  if (count === 0) return { ok: true, count: 0, undoId: "" };
  // Undo records past their window are of no use: clear them, as delete does with its trash.
  const undo = db.repo<BoughtRecord>(BOUGHT_UNDO);
  for (const old of await undo.list({ where: [{ field: "createdAt", op: "<", value: new Date(now.getTime() - BOUGHT_KEEP_MS).toISOString() }] })) {
    await undo.delete(old.id);
  }
  const saved = await undo.create(record);
  return { ok: true, count, undoId: saved.id };
}

/** "ביטול" after "עדכון המלאי": items nobody changed since go back. Only the same person, soon after. */
export async function undoBought(db: Db, undoId: string, by: string, now: Date = new Date()): Promise<boolean> {
  const repo = db.repo<BoughtRecord>(BOUGHT_UNDO);
  const record = await repo.get(String(undoId));
  if (!record || record.by !== by) return false;
  // One try per record: delete first, so a second tap (or a late one) never restores twice.
  await repo.delete(record.id);
  if (now.getTime() - Date.parse(record.createdAt) > (DELETE_UNDO_SECONDS + 20) * 1000) return false;
  // A new item goes away only while its amount is still what was bought.
  for (const c of record.created ?? []) {
    if ((await getItem(db, c.id))?.amount === c.amount) await deleteItem(db, c.id, by);
  }
  for (const i of record.items) {
    await stored(db).mutate(i.id, (current) => (sameValues(stockValues(fromStored(current)), i.after) ? i.before : undefined));
  }
  return true;
}

/** "הוסף לרשימה" on a suggestion. */
export async function addToList(db: Db, id: string, by = "", actor = "", now: Date = new Date()): Promise<void> {
  const result = await mutateItem(db, id, () => ({ needNow: true, offList: false, addedBy: by, checked: false }));
  if (result) await log(db, actor, "list", itemEntity(result.after), [], now);
}

/** "לא צריך": hide the suggestion for a week. */
export async function dismissSuggestion(db: Db, id: string, now: Date = new Date()): Promise<void> {
  const hiddenUntil = new Date(now.getTime() + SUGGESTION_HIDE_DAYS * DAY_MS).toISOString();
  await mutateItem(db, id, () => ({ hiddenUntil }));
}

/** "ביטול" after "הוסף לרשימה" (takes the item off the list again) or "לא צריך" (shows the suggestion again). */
export async function undoSuggestion(db: Db, id: string, kind: "add" | "dismiss", actor = "", now: Date = new Date()): Promise<void> {
  if (kind === "dismiss") {
    await mutateItem(db, id, () => ({ hiddenUntil: null }));
    return;
  }
  const result = await mutateItem(db, id, () => ({ needNow: false, offList: false, checked: false, addedBy: "" }));
  if (result && needsBuying(result.before)) await log(db, actor, "unlist", itemEntity(result.after), [], now);
}

export async function deleteItem(db: Db, id: string, actor = "", now: Date = new Date()): Promise<void> {
  const before = actor ? await getItem(db, id) : undefined;
  await stored(db).delete(id);
  await deleteUses(db, id);
  if (before) await log(db, actor, "delete", itemEntity(before), [], now, itemSnapshot(before, await listStores(db)));
}

/** Delete the items picked in the list's select mode. Each id once; empty ids are skipped. Returns how many. */
export async function deleteItems(db: Db, ids: readonly string[], actor = "", now: Date = new Date()): Promise<number> {
  const unique = [...new Set(ids.filter(Boolean))];
  for (const id of unique) await deleteItem(db, id, actor, now);
  return unique.length;
}

export const TRASH = "inventory-trash";
/** The undo toast lasts this long; the server allows undo a little longer. */
export const DELETE_UNDO_SECONDS = 10;
const TRASH_KEEP_MS = 60 * 60 * 1000;
/** Deleting more than this many at once still asks first. */
export const BULK_CONFIRM_OVER = 5;

type TrashRecord = { id: string; by: string; createdAt: string; items: StoredItem[]; uses: Use[] };
export type DeleteResult = { count: number; text: string; undoId: string };

/** "נמחק: חלב" / "נמחקו 3 פריטים". */
export function deletedText(names: readonly string[]): string {
  return names.length === 1 ? `נמחק: ${names[0]}` : `נמחקו ${names.length} פריטים`;
}

/** Bulk delete asks first only above this many items. */
export function needsBulkConfirm(count: number): boolean {
  return count > BULK_CONFIRM_OVER;
}

/**
 * Delete items and keep what is needed to bring them back (ids, rates, list state, uses).
 * Old trash is purged here, no extra job. Missing ids are skipped.
 */
export async function deleteItemsWithUndo(db: Db, ids: readonly string[], by: string, actor = "", now: Date = new Date()): Promise<DeleteResult> {
  const trash = db.repo<TrashRecord>(TRASH);
  for (const old of await trash.list({ where: [{ field: "createdAt", op: "<", value: new Date(now.getTime() - TRASH_KEEP_MS).toISOString() }] })) {
    await trash.delete(old.id);
  }
  const items: StoredItem[] = [];
  const uses: Use[] = [];
  for (const id of new Set(ids.filter(Boolean))) {
    const item = await stored(db).get(id);
    if (!item) continue;
    items.push(item);
    uses.push(...(await db.repo<Use>(USES_COLLECTION).list({ where: [{ field: "itemId", op: "==", value: id }] })));
    await deleteItem(db, id, actor, now);
  }
  if (items.length === 0) return { count: 0, text: "", undoId: "" };
  const record = await trash.create({ by, createdAt: now.toISOString(), items, uses });
  return { count: items.length, text: deletedText(items.map((i) => i.name)), undoId: record.id };
}

/** `restored` is false when nothing came back. `taken` are names skipped because the pantry already has that name. */
export type UndoDeleteResult = { restored: boolean; taken: string[] };

/** Short note after an undo that skipped items: "כבר במלאי: חלב". Empty when nothing was skipped. */
export function undoTakenText(taken: readonly string[]): string {
  return taken.length === 0 ? "" : `כבר במלאי: ${taken.join(", ")}`;
}

/**
 * Bring back what one delete removed, with the same ids. `restored` is false when it is gone, too old or not yours.
 * An item whose name is now taken (someone added it again) stays out, with its uses.
 */
export async function undoDelete(db: Db, undoId: string, by: string, actor = "", now: Date = new Date()): Promise<UndoDeleteResult> {
  const none: UndoDeleteResult = { restored: false, taken: [] };
  const trash = db.repo<TrashRecord>(TRASH);
  const record = await trash.get(String(undoId));
  if (!record || record.by !== by) return none;
  // One undo per record, even when two taps arrive together.
  await trash.delete(record.id);
  if (now.getTime() - Date.parse(record.createdAt) > (DELETE_UNDO_SECONDS + 20) * 1000) return none;
  const present = await listItems(db);
  const taken: string[] = [];
  const back = new Set<string>();
  for (const { id, ...item } of record.items) {
    if (findDuplicate(present, item.name, id)) {
      taken.push(item.name);
      continue;
    }
    await stored(db).set(id, item);
    back.add(id);
    await log(db, actor, "add", itemEntity(fromStored({ id, ...item })), [], now);
  }
  for (const { id, ...use } of record.uses) if (back.has(use.itemId)) await db.repo<Use>(USES_COLLECTION).set(id, use);
  return { restored: taken.length < record.items.length, taken };
}

/** "נבחר פריט אחד" / "נבחרו 3 פריטים" on the select bar. */
export function selectedText(count: number): string {
  if (count === 0) return "לא נבחרו פריטים";
  return count === 1 ? "נבחר פריט אחד" : `נבחרו ${count} פריטים`;
}

/** The question before a bulk delete. */
export function bulkDeleteQuestion(count: number): string {
  return count === 1 ? "למחוק פריט אחד?" : `למחוק ${count} פריטים?`;
}

export async function countLow(db: Db): Promise<number> {
  return lowItems(await listItems(db)).length;
}
