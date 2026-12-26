import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addBought, addItem, undoBought, type Item } from "@/lib/inventory";
import { addBoughtWithMeals, boughtListed, mealLinesByItem, mealQty, undoBoughtWithMeals } from "@/lib/bought-meals";
import { ONE_OFFS, type OneOff } from "@/lib/shopping";

const NOW = new Date("2026-12-26T10:00:00Z");
const db = () => getDb();
const meal = (name: string, extra: Partial<OneOff> = {}): Omit<OneOff, "id"> => ({
  name, checked: false, addedBy: "", createdAt: "x", mealId: "m1", mealKey: name, group: "ארוחה: שישי", ...extra,
});
const oneOffs = async () => db().repo<OneOff>(ONE_OFFS).list();

async function pantry(name: string, extra: Record<string, string> = {}): Promise<Item> {
  const r = await addItem(db(), { name, category: "אפייה", place: "מזווה", amount: "3", want: "1", ...extra }, NOW);
  if (!r.ok) throw new Error("add failed");
  return r.item;
}

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("mealLinesByItem / boughtListed / mealQty", () => {
  it("matches meal lines to pantry items by name, ignores plain one-offs and unknown names", async () => {
    const eggs = await pantry("ביצים");
    const lines = [
      { id: "a", ...meal(" ביצים ") },
      { id: "b", ...meal("זעפרן") },
      { id: "c", ...meal("ביצים", { mealId: undefined }) },
    ] as OneOff[];
    const found = mealLinesByItem([eggs], lines);
    expect([...found.keys()]).toEqual([eggs.id]);
    expect(found.get(eggs.id)!.map((o) => o.id)).toEqual(["a"]);
    expect(boughtListed([eggs], found)).toEqual([{ item: eggs, mealOnly: true }]);
    expect(boughtListed([eggs], new Map())).toEqual([]);
  });

  it("quantity: meal amount, converted unit, or one step", async () => {
    const eggs = await pantry("ביצים");
    expect(mealQty(eggs, [{ id: "a", ...meal("ביצים", { amount: 12, unit: eggs.unit }) } as OneOff])).toBe(12);
    expect(mealQty(eggs, [{ id: "a", ...meal("ביצים") } as OneOff])).toBe(1);
    expect(mealQty({ unit: "ק״ג" }, [{ id: "a", ...meal("קמח", { amount: 500, unit: "גרם" }) } as OneOff])).toBe(0.5);
    expect(mealQty({ unit: "ק״ג" }, [{ id: "a", ...meal("קמח", { amount: 2, unit: "ליטר" }) } as OneOff])).toBe(1);
  });
});

describe("odd meal lines", () => {
  it("a line without a unit counts in the item's unit; unknown ids and lines without a key are fine", async () => {
    const eggs = await pantry("ביצים");
    expect(mealQty(eggs, [{ id: "a", ...meal("ביצים", { amount: 6, unit: undefined }) } as OneOff])).toBe(6);
    await db().repo<OneOff>(ONE_OFFS).create(meal("ביצים", { mealKey: undefined }));
    const r = await addBoughtWithMeals(db(), [{ id: "gone", qty: "1" }, { id: eggs.id, qty: "1" }], "e@x", "", NOW);
    if (!r.ok) throw new Error("x");
    expect(await oneOffs()).toHaveLength(0);
    expect(await undoBoughtWithMeals(db(), r.undoId, "e@x", (d, i, b) => undoBought(d, i, b, NOW))).toBe(true);
    expect(await oneOffs()).toHaveLength(1);
  });
});

describe("addBoughtWithMeals / undoBoughtWithMeals", () => {
  it("bought eggs take the meal line off the list, and undo brings it back", async () => {
    const eggs = await pantry("ביצים");
    const flour = await pantry("קמח");
    const repo = db().repo<OneOff>(ONE_OFFS);
    await repo.create(meal("ביצים"));
    await repo.create(meal("קמח"));
    const r = await addBoughtWithMeals(db(), [{ id: eggs.id, qty: "12" }], "e@x", "e@x", NOW);
    expect(r.ok && r.count).toBe(1);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["קמח"]);
    expect(flour.id).toBeTruthy();
    if (!r.ok) throw new Error("x");
    expect(await undoBoughtWithMeals(db(), r.undoId, "e@x", (d, i, b) => undoBought(d, i, b, NOW))).toBe(true);
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["ביצים", "קמח"]);
  });

  it("a typed name that is a pantry item also clears its meal line", async () => {
    await pantry("חלב");
    await db().repo<OneOff>(ONE_OFFS).create(meal("חלב"));
    const r = await addBoughtWithMeals(db(), [{ id: "new-0", qty: "1", name: "חלב" }], "e@x", "e@x", NOW);
    expect(r.ok && r.count).toBe(1);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("a new name or no meal line changes nothing else; a bad amount saves nothing", async () => {
    const eggs = await pantry("ביצים");
    await db().repo<OneOff>(ONE_OFFS).create(meal("ביצים"));
    expect((await addBoughtWithMeals(db(), [{ id: eggs.id, qty: "abc" }], "e@x")).ok).toBe(false);
    expect(await oneOffs()).toHaveLength(1);
    expect(await addBoughtWithMeals(db(), [], "e@x")).toEqual({ ok: true, count: 0, undoId: "" });
    const r = await addBoughtWithMeals(db(), [{ id: "new-0", qty: "2", name: "תפוזים" }], "e@x", "", NOW);
    expect(r.ok && r.count).toBe(1);
    expect(await oneOffs()).toHaveLength(1);
    if (!r.ok) throw new Error("x");
    expect(await undoBoughtWithMeals(db(), r.undoId, "e@x", (d, i, b) => undoBought(d, i, b, NOW))).toBe(true);
  });

  it("undo by someone else or after the window leaves the meal line off", async () => {
    const eggs = await pantry("ביצים");
    await db().repo<OneOff>(ONE_OFFS).create(meal("ביצים"));
    const r = await addBoughtWithMeals(db(), [{ id: eggs.id, qty: "1" }], "e@x", "", NOW);
    if (!r.ok) throw new Error("x");
    expect(await undoBoughtWithMeals(db(), r.undoId, "other", undoBought)).toBe(false);
    expect(await oneOffs()).toHaveLength(0);
    const again = await addBought(db(), [{ id: eggs.id, qty: "1" }], "e@x");
    expect(again.ok).toBe(true);
    const failing = await undoBoughtWithMeals(db(), "none", "e@x", async () => false);
    expect(failing).toBe(false);
  });

  it("when the stock undo fails the meal line stays off", async () => {
    const eggs = await pantry("ביצים");
    await db().repo<OneOff>(ONE_OFFS).create(meal("ביצים"));
    const r = await addBoughtWithMeals(db(), [{ id: eggs.id, qty: "1" }], "e@x", "", NOW);
    if (!r.ok) throw new Error("x");
    expect(await undoBoughtWithMeals(db(), r.undoId, "e@x", async () => false)).toBe(false);
    expect(await oneOffs()).toHaveLength(0);
  });
});
