import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, listItems, COLLECTION as INVENTORY, type Item } from "@/lib/inventory";
import { allLines, finishShopping, loadSections, ONE_OFFS, promoteOneOff, setLineChecked, undoFinish, type OneOff } from "@/lib/shopping";
import {
  addDish as addDishOnly,
  confirmMealList,
  addMeal,
  deleteMeal,
  getMeal,
  loadMealPage,
  loadSyncedSections,
  statusText,
  syncAllMeals,
  toggleIngredient,
  updateMeal,
} from "./meals";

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

const input = { name: "ארוחת שישי", date: "11/12/2026", time: "20:00", guests: "8" };
const oneOffs = () => getDb().repo<OneOff>(ONE_OFFS).list();
const stock = (name: string, amount: string) => addItem(getDb(), { name, place: "מזווה", category: "אחר", amount, want: "1" });
const pantryItem = async (name: string) => (await listItems(getDb())).find((i) => i.name === name)!;

async function newMeal(o: Partial<typeof input> = {}) {
  const r = await addMeal(getDb(), { ...input, ...o });
  if (!r.ok) throw new Error("setup");
  return r.meal;
}

describe("meals and the list stay in sync", () => {
  it("bought lines are not added again when a dish is added (#304)", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "שקשוקה", "לימון, סוכר, חמאה");
    const lines = allLines(await loadSections(db));
    for (const l of lines.filter((x) => x.name !== "חמאה")) await setLineChecked(db, l.key, true);
    expect(await finishShopping(db, { storeId: "", amount: "", paidBy: "u" })).toMatchObject({ ok: true, count: 2 });
    expect((await getMeal(db, m.id))!.overrides).toEqual({ לימון: "have", סוכר: "have" });
    await addDish(db, m.id, "לחם שום", "לחם, שום");
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["חמאה", "לחם", "שום"]);
    const rows = (await loadMealPage(db, m.id))!.rows;
    expect(rows.filter((r) => r.status === "have").map((r) => r.name)).toEqual(["לימון", "סוכר"]);
  });

  it("undo of the finish puts the meal line back as לקנות", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const [one] = await oneOffs();
    await setLineChecked(db, `o:${one.id}`, true);
    const done = await finishShopping(db, { storeId: "", amount: "", paidBy: "u" });
    if (!done.ok) throw new Error("setup");
    await undoFinish(db, done.undoId, "u");
    expect((await getMeal(db, m.id))!.overrides).toEqual({ בצל: "buy" });
    expect(await oneOffs()).toMatchObject([{ name: "בצל", checked: true }]);
    // The meal is gone by the time of a second undo: nothing breaks.
    const [again] = await oneOffs();
    const second = await finishShopping(db, { storeId: "", amount: "", paidBy: "u" });
    if (!second.ok) throw new Error("setup");
    expect(again.checked).toBe(true);
    await deleteMeal(db, m.id);
    await undoFinish(db, second.undoId, "u");
    expect(await getMeal(db, m.id)).toBeUndefined();
  });

  it("a pantry item that ran out is not listed twice (#305)", async () => {
    const db = getDb();
    await stock("שמן זית", "0");
    const m = await newMeal();
    await addDish(db, m.id, "סלט", "שמן זית, בצל");
    expect((await oneOffs()).map((o) => o.name)).toEqual(["בצל"]);
    expect(allLines(await loadSections(db)).map((l) => l.name).sort()).toEqual(["בצל", "שמן זית"]);
    expect((await loadMealPage(db, m.id))!.onList).toBe(2);
  });

  it("an in-stock pantry item forced to לקנות gets a line", async () => {
    const db = getDb();
    await stock("מלח", "2");
    const m = await newMeal();
    await addDish(db, m.id, "א", "מלח");
    await toggleIngredient(db, m.id, "מלח");
    expect(await oneOffs()).toHaveLength(0);
    await confirmMealList(db, m.id);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["מלח"]);
  });

  it("a pantry item that ran out or is low uses its pantry line, which says which meals need it (#365, #370)", async () => {
    const db = getDb();
    await stock("פלפל", "0");
    await stock("ביצים", "1");
    await db.repo<Item>(INVENTORY).mutate((await pantryItem("ביצים")).id, () => ({ want: 12, min: 12 }));
    const m = await newMeal();
    await addDish(db, m.id, "א", "פלפל, ביצים");
    const later = await newMeal({ name: "ארוחת שבת", date: "12/12/2026" });
    await addDish(db, later.id, "ב", "ביצים");
    expect(await oneOffs()).toHaveLength(0);
    const lines = allLines(await loadSyncedSections(db, new Date("2026-12-05T10:00:00Z")));
    expect(lines.map((l) => [l.name, l.note])).toEqual([
      ["ביצים", "לארוחת שישי, לארוחת שבת"],
      ["פלפל", "לארוחת שישי"],
    ]);
    expect((await loadMealPage(db, m.id))!.rows.map((r) => [r.name, r.pantry, r.status])).toEqual([
      ["פלפל", "נגמר", "buy"],
      ["ביצים", "יש 1", "buy"],
    ]);
  });

  it("the meal and the list follow the pantry when it changes", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "חמאה, סוכר");
    expect((await loadMealPage(db, m.id))!.onList).toBe(2);
    await stock("חמאה", "2");
    await stock("סוכר", "2");
    expect((await loadMealPage(db, m.id))!.onList).toBe(0);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("only upcoming meals put lines on the list (#317)", async () => {
    const db = getDb();
    const past = await newMeal({ name: "ארוחת חג", date: "28/11/2026" });
    await addDish(db, past.id, "א", "חמאה");
    expect(await oneOffs()).toHaveLength(0);
    expect((await loadMealPage(db, past.id))!.onList).toBe(0);
    const soon = await newMeal();
    await addDish(db, soon.id, "א", "בצל");
    expect(await oneOffs()).toHaveLength(1);
  });

  it("when a meal passes, its lines leave the list; lines of a deleted meal too", async () => {
    const db = getDb();
    const soon = await newMeal({ date: "05/12/2026" });
    await addDish(db, soon.id, "א", "בצל");
    const repo = db.repo<OneOff>(ONE_OFFS);
    await repo.create({ name: "x", checked: false, addedBy: "", createdAt: "x", mealId: "deleted", mealKey: "x", group: "g" });
    await repo.create({ name: "חופשי", checked: false, addedBy: "", createdAt: "x" });
    await syncAllMeals(db, new Date("2026-12-05T10:00:00Z"));
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["בצל", "חופשי"]);
    const after = await loadSyncedSections(db, new Date("2026-12-05T20:00:00Z"));
    expect(after[0].groups.map((g) => g.title)).toEqual(["עוד דברים"]);
  });
});

it("statusText", () => {
  expect(statusText({ status: "buy", inPantry: false })).toBe("לקנות");
  expect(statusText({ status: "have", inPantry: true })).toBe("יש");
  expect(statusText({ status: "have", inPantry: false })).toBe("נקנה");
});

describe("save to pantry from a one-off line (#364)", () => {
  it("the line goes away and the new item is on the list", async () => {
    const db = getDb();
    const repo = db.repo<OneOff>(ONE_OFFS);
    const one = await repo.create({ name: "נורות LED", checked: false, addedBy: "", createdAt: "x" });
    const added = await addItem(db, { name: "נורות LED", place: "מזווה", category: "אחר", amount: "0", want: "1" });
    if (!added.ok) throw new Error("setup");
    expect(await promoteOneOff(db, one.id, added.item.id, "דפנה")).toBe(true);
    expect(await oneOffs()).toHaveLength(0);
    expect(allLines(await loadSections(db)).map((l) => l.name)).toEqual(["נורות LED"]);
    expect(await promoteOneOff(db, one.id, added.item.id, "דפנה")).toBe(false);
  });

  it("a meal line is left alone", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const [one] = await oneOffs();
    expect(await promoteOneOff(db, one.id, "item", "x")).toBe(false);
    expect(await oneOffs()).toHaveLength(1);
  });
});

describe("amounts on ingredients (#556)", () => {
  it("the list line gets the missing amount, and it follows the pantry and the dishes", async () => {
    const db = getDb();
    await stock("ביצים", "1");
    const m = await newMeal({ guests: "6" });
    await addDish(db, m.id, "שקשוקה", "6 ביצים, מלפפון");
    await addDish(db, m.id, "עוגה", "2 ביצים");
    expect((await oneOffs()).map((o) => [o.name, o.amount ?? null, o.unit ?? null]).sort()).toEqual([
      ["ביצים", 7, "יח׳"],
      ["מלפפון", null, null],
    ]);
    const lines = allLines(await loadSections(db));
    expect(lines.find((l) => l.name === "ביצים")).toMatchObject({ qty: "×7", note: "לארוחת שישי" });
    expect(lines.find((l) => l.name === "מלפפון")!.qty).toBe("");
    // The pantry gets more: the amount follows (the meal page syncs on load).
    const egg = await pantryItem("ביצים");
    await getDb().repo<Item>(INVENTORY).update(egg.id, { amount: 4 });
    await loadMealPage(db, m.id);
    expect((await oneOffs()).find((o) => o.name === "ביצים")!.amount).toBe(4);
    // Enough at home: no line.
    await getDb().repo<Item>(INVENTORY).update(egg.id, { amount: 8 });
    await loadMealPage(db, m.id);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["מלפפון"]);
    // A tap to buy anyway puts the whole amount on the line.
    await toggleIngredient(db, m.id, "ביצים");
    await confirmMealList(db, m.id);
    expect((await oneOffs()).find((o) => o.name === "ביצים")).toMatchObject({ amount: 8, unit: "יח׳" });
  });

  it("the same ingredient in two meals adds up on one line", async () => {
    const db = getDb();
    const a = await newMeal();
    const b = await newMeal({ name: "ארוחת שבת", date: "12/12/2026" });
    await addDish(db, a.id, "א", "4 ביצים");
    await addDish(db, b.id, "ב", "3 ביצים");
    expect(allLines(await loadSections(db)).filter((l) => l.name === "ביצים")).toMatchObject([{ qty: "×7", note: "2 ארוחות" }]);
  });

  it("changing guests scales the typed amounts only when asked", async () => {
    const db = getDb();
    const m = await newMeal({ guests: "6" });
    await addDish(db, m.id, "שקשוקה", "6 ביצים, מלפפון, 1 ק״ג עגבניות");
    await updateMeal(db, m.id, { ...input, guests: "8" });
    expect((await getMeal(db, m.id))!.dishes[0].ingredients).toEqual(["6 ביצים", "מלפפון", "1 ק״ג עגבניות"]);
    // Scaling with the same count changes nothing.
    await updateMeal(db, m.id, { ...input, guests: "8" }, true);
    expect((await getMeal(db, m.id))!.dishes[0].ingredients[0]).toBe("6 ביצים");
    await updateMeal(db, m.id, { ...input, guests: "4" }, true);
    expect((await getMeal(db, m.id))!.dishes[0].ingredients).toEqual(["3 ביצים", "מלפפון", "0.5 ק״ג עגבניות"]);
    expect((await oneOffs()).find((o) => o.name === "ביצים")!.amount).toBe(3);
  });
});
