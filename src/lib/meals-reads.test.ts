import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, listItems, COLLECTION as INVENTORY } from "@/lib/inventory";
import { allLines, ONE_OFFS } from "@/lib/shopping";
import { addDish as addDishOnly, addMeal, confirmMealList, loadSyncedSections } from "./meals";

/** A dish, then the person taps "הוספה לרשימה": these tests look at the list after that. */
async function addDish(...args: Parameters<typeof addDishOnly>) {
  const r = await addDishOnly(...args);
  await confirmMealList(args[0], args[1]);
  return r;
}


beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-04T10:00:00Z") });
});
afterEach(() => vi.useRealTimers());

/** The shared Db, with every list() and write counted per collection. */
function counting() {
  const db = getDb();
  const lists: Record<string, number> = {};
  const writes: string[] = [];
  const wrapped = {
    ...db,
    repo: (name: string) => {
      const r = db.repo<never>(name) as unknown as Record<string, (...a: unknown[]) => unknown>;
      return new Proxy(r, {
        get: (t, k: string) => {
          if (k === "list") return (...a: unknown[]) => ((lists[name] = (lists[name] ?? 0) + 1), t.list(...a));
          if (["create", "update", "delete", "mutate"].includes(k)) return (...a: unknown[]) => (writes.push(`${name}.${k}`), t[k](...a));
          return t[k];
        },
      });
    },
  } as unknown as typeof db;
  return { db: wrapped, lists, writes };
}

async function setup() {
  const real = getDb();
  for (const [i, date] of ["11/12/2026", "12/12/2026", "13/12/2026"].entries()) {
    const r = await addMeal(real, { name: `ארוחה ${i}`, date, time: "20:00", guests: "8" });
    if (!r.ok) throw new Error("setup");
    await addDish(real, r.meal.id, "מנה", "לימון, סוכר");
  }
  await addItem(real, { name: "חלב", place: "מזווה", category: "אחר", amount: "1", want: "1" });
}

describe("the shopping page reads each collection once (#559)", () => {
  it("lists the pantry and one-offs once and writes nothing when the list is in line", async () => {
    await setup();
    const { db, lists, writes } = counting();
    const items = await listItems(db);
    const sections = await loadSyncedSections(db, new Date(), { items });
    expect(allLines(sections).map((l) => l.name)).toContain("לימון");
    expect(lists[INVENTORY]).toBe(1);
    // One list for the sync, one for the page.
    expect(lists[ONE_OFFS]).toBe(2);
    expect(writes).toEqual([]);
  });

  it("lists the pantry once when the caller has not read it", async () => {
    await setup();
    const { db, lists } = counting();
    await loadSyncedSections(db);
    expect(lists[INVENTORY]).toBe(1);
  });
});
