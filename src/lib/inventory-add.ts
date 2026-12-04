import { isPlace, type Category, type Place } from "@/lib/inventory";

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

/** The "added" name from the query, cut to a safe length. "" when missing. */
export function addedName(value: unknown, max = 80): string {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" ? v.slice(0, max) : "";
}
