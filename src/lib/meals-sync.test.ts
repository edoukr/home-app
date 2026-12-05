import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, listItems, COLLECTION as INVENTORY, type Item } from "@/lib/inventory";
import { allLines, finishShopping, loadSections, ONE_OFFS, promoteOneOff, setLineChecked, undoFinish, type OneOff } from "@/lib/shopping";
import {
  addDish,
  addMeal,
  deleteMeal,
  getMeal,
  loadMealPage,
  loadSyncedSections,
  statusText,
  syncAllMeals,
  toggleIngredient,
} from "./meals";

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
    expect((await oneOffs()).map((o) => o.name)).toEqual(["מלח"]);
  });

  it("a pantry item that ran out or is low uses its pantry line, which says which meals need it (#365, #370)", async () => {
    const db = getDb();
    await stock("פלפל", "0");
    await stock("ביצים", "1");
    await db.repo<Item>(INVENTORY).mutate((await pantryItem("ביצים")).id, () => ({ want: 12 }));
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
  expect(statusText({ status: "have", inPantry: true })).toBe("יש במזווה");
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
