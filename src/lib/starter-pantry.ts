import type { Db } from "@/lib/db";
import { addItem, CATEGORIES, listItems, setState, type Category, type Place } from "@/lib/inventory";
import { findDuplicate, normalizeName, suggestPlace } from "@/lib/inventory-add";
import type { Unit } from "@/lib/units";

export type StarterItem = { name: string; category: Category; unit: Unit };

/** Common Israeli basics. The place comes from the category (see `suggestPlace`). */
export const STARTER_ITEMS: readonly StarterItem[] = [
  { name: "עגבניות", category: "פירות וירקות", unit: "ק״ג" },
  { name: "מלפפונים", category: "פירות וירקות", unit: "ק״ג" },
  { name: "בצל", category: "פירות וירקות", unit: "ק״ג" },
  { name: "תפוחי אדמה", category: "פירות וירקות", unit: "ק״ג" },
  { name: "לימון", category: "פירות וירקות", unit: "יח׳" },
  { name: "לחם", category: "לחם ומאפים", unit: "יח׳" },
  { name: "פיתות", category: "לחם ומאפים", unit: "יח׳" },
  { name: "חלב", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "ביצים", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "גבינה צהובה", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "קוטג׳", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "יוגורט", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "חמאה", category: "מוצרי חלב וביצים", unit: "יח׳" },
  { name: "חזה עוף", category: "בשר ודגים", unit: "ק״ג" },
  { name: "ירקות קפואים", category: "קפואים", unit: "יח׳" },
  { name: "אורז", category: "יבשים (אורז, פסטה, קטניות)", unit: "יח׳" },
  { name: "פסטה", category: "יבשים (אורז, פסטה, קטניות)", unit: "יח׳" },
  { name: "קוסקוס", category: "יבשים (אורז, פסטה, קטניות)", unit: "יח׳" },
  { name: "עדשים", category: "יבשים (אורז, פסטה, קטניות)", unit: "יח׳" },
  { name: "קמח", category: "אפייה", unit: "יח׳" },
  { name: "סוכר", category: "אפייה", unit: "יח׳" },
  { name: "טונה", category: "שימורים", unit: "יח׳" },
  { name: "תירס", category: "שימורים", unit: "יח׳" },
  { name: "רסק עגבניות", category: "שימורים", unit: "יח׳" },
  { name: "קטשופ", category: "רטבים וממרחים", unit: "יח׳" },
  { name: "טחינה", category: "רטבים וממרחים", unit: "יח׳" },
  { name: "ריבה", category: "רטבים וממרחים", unit: "יח׳" },
  { name: "שמן", category: "שמנים וחומץ", unit: "ליטר" },
  { name: "חומץ", category: "שמנים וחומץ", unit: "יח׳" },
  { name: "מלח", category: "תבלינים", unit: "יח׳" },
  { name: "פלפל שחור", category: "תבלינים", unit: "יח׳" },
  { name: "קפה", category: "קפה ותה", unit: "יח׳" },
  { name: "תה", category: "קפה ותה", unit: "יח׳" },
  { name: "מים מינרליים", category: "משקאות", unit: "יח׳" },
  { name: "נייר טואלט", category: "ניקיון", unit: "יח׳" },
  { name: "נוזל כלים", category: "ניקיון", unit: "יח׳" },
  { name: "אבקת כביסה", category: "ניקיון", unit: "יח׳" },
  { name: "שקיות אשפה", category: "ניקיון", unit: "יח׳" },
  { name: "סבון ידיים", category: "היגיינה", unit: "יח׳" },
  { name: "שמפו", category: "היגיינה", unit: "יח׳" },
  { name: "משחת שיניים", category: "היגיינה", unit: "יח׳" },
];

export type StarterGroup = { category: Category; items: StarterItem[] };

/** The basics grouped by category, in the order we walk the supermarket. */
export function starterGroups(): StarterGroup[] {
  return CATEGORIES.map((category) => ({ category, items: STARTER_ITEMS.filter((i) => i.category === category) })).filter((g) => g.items.length > 0);
}

/** Names of the basics that are already in the pantry (matched by `normalizeName`). */
export async function starterInPantry(db: Db): Promise<string[]> {
  const existing = await listItems(db);
  return STARTER_ITEMS.filter((i) => findDuplicate(existing, i.name)).map((i) => i.name);
}

export function starterPlace(item: StarterItem): Place {
  return suggestPlace(item.category, null);
}

export const STARTER_TITLE = "התחילו עם מוצרי בסיס";

export type StarterResult = { added: number; skipped: number };

/**
 * Add the ticked basics. Names that are not in the list, repeated, or already in the pantry are skipped.
 * Basics start as not counted (Edo, 2026-12-16, #902): "יש" is not on the shopping list.
 * Items named in `missing` start as "נגמר", so they are on the shopping list. Counting is opt-in on the item page.
 */
export async function addStarterItems(db: Db, names: readonly string[], missing: readonly string[] = [], now: Date = new Date(), addedBy = "", actor = ""): Promise<StarterResult> {
  const wanted = new Set(names.map(normalizeName));
  const out = new Set(missing.map(normalizeName));
  const existing = await listItems(db);
  let added = 0;
  let skipped = 0;
  for (const item of STARTER_ITEMS) {
    if (!wanted.has(normalizeName(item.name))) continue;
    if (findDuplicate(existing, item.name)) {
      skipped++;
      continue;
    }
    const result = await addItem(db, { name: item.name, place: starterPlace(item), category: item.category, amount: "", unit: item.unit, want: "1", counted: "no" }, now, addedBy, actor);
    if (result.ok && out.has(normalizeName(item.name))) await setState(db, result.item.id, "out", actor, now, false);
    added++;
  }
  return { added, skipped };
}

/** "נוספו 5 פריטים", "נוסף פריט אחד", plus how many were already there. */
export function starterResultText({ added, skipped }: StarterResult): string {
  const base = added === 0 ? "לא נוספו פריטים" : added === 1 ? "נוסף פריט אחד" : `נוספו ${added} פריטים`;
  return skipped > 0 ? `${base} (${skipped} כבר במלאי)` : base;
}

/** Label of the have/missing switch on a picked item. */
export function starterStateText(missing: boolean): string {
  return missing ? "חסר" : "יש לנו";
}

/** Label that replaces the have/missing switch on a basic that is already in the pantry. */
export const STARTER_IN_PANTRY = "במלאי";

/** Button text: "הוספת 3 פריטים". With `allIn` (every basic is already in the pantry): "הכול כבר במלאי". */
export function starterButtonText(count: number, allIn = false): string {
  if (allIn) return "הכול כבר במלאי";
  return count === 0 ? "בחרו פריטים" : count === 1 ? "הוספת פריט אחד" : `הוספת ${count} פריטים`;
}
