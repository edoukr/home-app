import type { Db } from "@/lib/db";
import { isPlace, listItems, type Category, type Item, type Place } from "@/lib/inventory";

/** Where a kind of item usually lives. "אחר" has no usual place. */
const CATEGORY_PLACE: Partial<Record<Category, Place>> = {
  "פירות וירקות": "מקרר",
  "לחם ומאפים": "מזווה",
  "מוצרי חלב וביצים": "מקרר",
  "בשר ודגים": "מקרר",
  "קפואים": "מקפיא",
  "יבשים (אורז, פסטה, קטניות)": "מזווה",
  "אפייה": "מזווה",
  "שימורים": "מזווה",
  "רטבים וממרחים": "מזווה",
  "שמנים וחומץ": "מזווה",
  "תבלינים": "מזווה",
  "קפה ותה": "מזווה",
  "חטיפים ומתוקים": "מזווה",
  "משקאות": "מזווה",
  "אלכוהול": "מזווה",
  "ניקיון": "ניקיון",
  "היגיינה": "אמבטיה",
};

/** Place when nothing else is known. */
export const FALLBACK_PLACE: Place = "מזווה";

/** Cookie that remembers the place of the last item added. */
export const LAST_PLACE_COOKIE = "inventory-last-place";

/** Place to pre-select: from the category, else the last place used, else the pantry. */
export function suggestPlace(category: string, lastPlace: string | null | undefined): Place {
  const fromCategory = CATEGORY_PLACE[category as Category];
  if (fromCategory) return fromCategory;
  return lastPlace && isPlace(lastPlace) ? lastPlace : FALLBACK_PLACE;
}

/** The fresh form after a save: it also tells what was added. `t` makes every save a new page. */
export function addAnotherUrl(name: string, now: Date): string {
  return `/inventory/new?added=${encodeURIComponent(name.trim())}&t=${now.getTime()}`;
}

/** The toast after a pantry save: "נשמר: קינואה". */
export function savedItemText(name: string): string {
  return `נשמר: ${name.trim()}`;
}

/**
 * Where a save returns to. Back on the pantry list (exact path, query kept) it carries
 * `saved=<id>&said=<text>`, so the list shows the toast and scrolls to the row. Other targets stay as they are.
 */
export function savedItemUrl(to: string, id: string, name: string): string {
  if (to.split(/[?#]/)[0] !== "/inventory" || to.includes("#")) return to;
  const query = new URLSearchParams(to.split("?")[1] ?? "");
  query.set("saved", id);
  query.set("said", savedItemText(name));
  return `/inventory?${query.toString()}`;
}

/** The "added" name from the query, cut to a safe length. "" when missing. */
export function addedName(value: unknown, max = 80): string {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v.slice(0, max) : "";
}

/** A name for comparing: trimmed, inner runs of spaces collapsed, lower case for Latin. */
export function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/** The item that already has this name, if any. */
export function findDuplicate(items: readonly Item[], name: string, exceptId = ""): Item | undefined {
  const key = normalizeName(name);
  return key ? items.find((i) => i.id !== exceptId && normalizeName(i.name) === key) : undefined;
}

export type DuplicateInfo = { id: string; name: string };

/** Id and name of the pantry item that blocks using `name`, if any. When editing, `exceptId` is the item itself. */
export async function duplicateOf(db: Db, name: string, exceptId = ""): Promise<DuplicateInfo | undefined> {
  const found = findDuplicate(await listItems(db), name, exceptId);
  return found && { id: found.id, name: found.name };
}

/** Text shown when the name is already in the pantry. */
export function duplicateText(name: string): string {
  return `${normalizeName(name)} כבר במלאי`;
}
