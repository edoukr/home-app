import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem } from "@/lib/inventory";
import { ONE_OFFS, type OneOff } from "@/lib/shopping";
import { addDish, addMeal, confirmMealList, getMeal, loadMealPage, removeDish, toggleIngredient } from "./meals";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-04T10:00:00Z") });
});
afterEach(() => vi.useRealTimers());

const oneOffs = async () => (await getDb().repo<OneOff>(ONE_OFFS).list()).map((o) => o.name).sort();
const input = { name: "ארוחת שישי", date: "11/12/2026", time: "20:00", guests: "6" };

async function newMeal(over: Partial<typeof input> = {}) {
  const r = await addMeal(getDb(), { ...input, ...over });
  if (!r.ok) throw new Error("setup");
  return r.meal;
}

describe("meal ingredients wait for one confirm (rule 8, #1092)", () => {
  it("a saved dish puts nothing on the list; the button sends the ticked ones once", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "סלט", "מלפפונים, לימון, שמן זית");
    expect(await oneOffs()).toEqual([]);
    expect(await loadMealPage(db, m.id)).toMatchObject({ pending: 3, onList: 0 });
    // Unticking a suggestion keeps it off.
    await toggleIngredient(db, m.id, "לימון");
    expect((await loadMealPage(db, m.id))!.pending).toBe(2);
    expect(await confirmMealList(db, m.id)).toBe(2);
    expect(await oneOffs()).toEqual(["מלפפונים", "שמן זית"]);
    expect(await loadMealPage(db, m.id)).toMatchObject({ pending: 0, onList: 2 });
    expect(await confirmMealList(db, m.id)).toBe(0);
  });

  it("a new dish after the confirm is a new suggestion; lines already on the list stay", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "סלט", "מלפפונים");
    await confirmMealList(db, m.id);
    await addDish(db, m.id, "קינוח", "שוקולד מריר");
    expect(await oneOffs()).toEqual(["מלפפונים"]);
    expect(await loadMealPage(db, m.id)).toMatchObject({ pending: 1, onList: 1 });
    await confirmMealList(db, m.id);
    expect(await oneOffs()).toEqual(["מלפפונים", "שוקולד מריר"]);
  });

  it("unticking a sent line takes it off; ticking it again is a suggestion, not a line", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "סלט", "מלפפונים");
    await confirmMealList(db, m.id);
    await toggleIngredient(db, m.id, "מלפפונים");
    expect(await oneOffs()).toEqual([]);
    await toggleIngredient(db, m.id, "מלפפונים");
    expect(await oneOffs()).toEqual([]);
    expect((await loadMealPage(db, m.id))!.pending).toBe(1);
  });

  it("an ingredient that leaves the meal and comes back is not sent by itself", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "סלט", "מלפפונים");
    await confirmMealList(db, m.id);
    await removeDish(db, m.id, (await getMeal(db, m.id))!.dishes[0].id);
    expect((await getMeal(db, m.id))!.listed).toEqual([]);
    await addDish(db, m.id, "סלט", "מלפפונים");
    expect(await oneOffs()).toEqual([]);
  });

  it("a pantry item that is low is on the list already: it is not counted as waiting", async () => {
    const db = getDb();
    await addItem(db, { name: "שום", place: "מזווה", category: "אחר", amount: "0", want: "2" });
    const m = await newMeal();
    await addDish(db, m.id, "א", "שום, בצל");
    expect(await loadMealPage(db, m.id)).toMatchObject({ pending: 1, onList: 1 });
    expect(await confirmMealList(db, m.id)).toBe(1);
    expect(await oneOffs()).toEqual(["בצל"]);
  });

  it("nothing for a meal that is over or does not exist", async () => {
    const db = getDb();
    const past = await newMeal({ date: "01/12/2026" });
    await addDish(db, past.id, "סלט", "בצל");
    expect(await confirmMealList(db, past.id)).toBe(0);
    expect(await loadMealPage(db, past.id)).toMatchObject({ pending: 0, onList: 0 });
    expect(await confirmMealList(db, "nope")).toBe(0);
    expect(await oneOffs()).toEqual([]);
  });
});
