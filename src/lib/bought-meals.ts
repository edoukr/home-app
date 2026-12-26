import type { Db } from "@/lib/db";
import { addBought, listItems, needsBuying, type BoughtLine, type BoughtResult, type Item } from "@/lib/inventory";
import { sameName } from "@/lib/inventory-search";
import { convertQty, sumQty } from "@/lib/meal-amounts";
import { ONE_OFFS, setMealOverride, type OneOff } from "@/lib/shopping";
import { stepFor } from "@/lib/units";

/** Meal lines on the list whose name is a pantry item, by item id. */
export function mealLinesByItem(items: readonly Item[], oneOffs: readonly OneOff[]): Map<string, OneOff[]> {
  const found = new Map<string, OneOff[]>();
  for (const o of oneOffs) {
    if (!o.mealId) continue;
    const item = items.find((i) => sameName(i.name, o.name));
    if (item) found.set(item.id, [...(found.get(item.id) ?? []), o]);
  }
  return found;
}

/** How much of an item the meals need, in the item's unit; one step when the amounts do not match. */
export function mealQty(item: Pick<Item, "unit">, lines: readonly OneOff[]): number {
  const parts = lines.flatMap((o) => (o.amount ? [{ qty: o.amount, unit: o.unit ?? item.unit }] : []));
  const total = sumQty(parts);
  const qty = total ? convertQty(total.qty, total.unit, item.unit) : null;
  return qty && qty > 0 ? qty : stepFor(item.unit);
}

/** Everything "קניתי" starts with: items that need buying, and items a meal line is waiting for. */
export function boughtListed(items: readonly Item[], meals: ReadonlyMap<string, OneOff[]>): { item: Item; mealOnly: boolean }[] {
  return items.filter((i) => needsBuying(i) || meals.has(i.id)).map((item) => ({ item, mealOnly: !needsBuying(item) }));
}

type MealRecord = { id: string; by: string; undoId: string; lines: OneOff[] };
export const BOUGHT_MEALS = "inventory-bought-meals";

/** "עדכון המלאי": like addBought, and the meal lines of what was bought leave the list (the meal learns it has them). */
export async function addBoughtWithMeals(db: Db, lines: readonly BoughtLine[], by: string, actor = "", now: Date = new Date()): Promise<BoughtResult> {
  const before = await listItems(db);
  const result = await addBought(db, lines, by, actor, now);
  if (!result.ok || result.count === 0) return result;
  const names = lines.flatMap((l) => {
    const item = before.find((i) => i.id === l.id);
    return item ? [item.name] : l.name ? [l.name] : [];
  });
  const repo = db.repo<OneOff>(ONE_OFFS);
  const gone = (await repo.list()).filter((o) => o.mealId && names.some((n) => sameName(n, o.name)));
  if (gone.length === 0) return result;
  for (const o of gone) {
    await repo.delete(o.id);
    if (o.mealId && o.mealKey) await setMealOverride(db, o.mealId, o.mealKey, "have");
  }
  await db.repo<MealRecord>(BOUGHT_MEALS).create({ by, undoId: result.undoId, lines: gone });
  return result;
}

/** "ביטול": the meal lines come back with the stock (only when the stock undo worked). */
export async function undoBoughtWithMeals(db: Db, undoId: string, by: string, undo: (db: Db, id: string, by: string) => Promise<boolean>): Promise<boolean> {
  const repo = db.repo<MealRecord>(BOUGHT_MEALS);
  const record = (await repo.list()).find((r) => r.undoId === undoId && r.by === by);
  const ok = await undo(db, undoId, by);
  if (!record) return ok;
  await repo.delete(record.id);
  if (!ok) return ok;
  for (const o of record.lines) {
    const copy: Partial<OneOff> = { ...o };
    delete copy.id;
    await db.repo<OneOff>(ONE_OFFS).create(copy as Omit<OneOff, "id">);
    if (o.mealId && o.mealKey) await setMealOverride(db, o.mealId, o.mealKey, "buy");
  }
  return ok;
}
