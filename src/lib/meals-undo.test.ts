import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { ONE_OFFS, type OneOff } from "@/lib/shopping";
import {
  addDish as addDishOnly,
  confirmMealList,
  addMeal,
  deleteMealWithUndo,
  ERRORS,
  getMeal,
  MAX_INGREDIENTS,
  removeDishWithUndo,
  undoDeleteMeal,
  undoRemoveDish,
  updateDish,
} from "./meals";

/** A dish, then the person taps "הוספה לרשימה": these tests look at the list after that. */
async function addDish(...args: Parameters<typeof addDishOnly>) {
  const r = await addDishOnly(...args);
  await confirmMealList(args[0], args[1]);
  return r;
}

const NOW = new Date("2026-12-04T10:00:00Z");
beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});
afterEach(() => vi.useRealTimers());

const oneOffs = () => getDb().repo<OneOff>(ONE_OFFS).list();

async function newMeal() {
  const r = await addMeal(getDb(), { name: "ארוחת שישי", date: "11/12/2026", time: "20:00", guests: "8" }, NOW);
  if (!r.ok) throw new Error("setup");
  return r.meal;
}

describe("updateDish", () => {
  it.each([
    ["one per line", "6 ביצים\nבצל", ["6 ביצים", "בצל"]],
    ["commas", "6 ביצים, בצל", ["6 ביצים", "בצל"]],
    ["amount after", "שמן ליטר, קמח קילו", ["שמן ליטר", "קמח קילו"]],
    ["half and fraction", "חצי קילו קמח, 1/2 כוס סוכר, ½ כוס מים", ["חצי קילו קמח", "1/2 כוס סוכר", "½ כוס מים"]],
    ["decimal comma in a line", "1.5 ליטר חלב\n2 גזר", ["1.5 ליטר חלב", "2 גזר"]],
    ["english", "2 eggs, Milk", ["2 eggs", "Milk"]],
    ["repeats and blanks dropped", "בצל,, בצל\n\n", ["בצל"]],
  ])("edits ingredients: %s", async (_name, text, expected) => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "שקשוקה", "עגבניה");
    const [dish] = (await getMeal(db, m.id))!.dishes;
    expect(await updateDish(db, m.id, dish.id, "  שקשוקה   חריפה ", text)).toEqual({ ok: true });
    const [after] = (await getMeal(db, m.id))!.dishes;
    expect(after).toEqual({ id: dish.id, name: "שקשוקה חריפה", ingredients: expected });
  });

  it("the shopping list follows the new ingredients", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const [dish] = (await getMeal(db, m.id))!.dishes;
    await updateDish(db, m.id, dish.id, "א", "שום");
    // The old line goes with the old ingredient; the new one waits for a tap.
    expect(await oneOffs()).toHaveLength(0);
    await confirmMealList(db, m.id);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["שום"]);
  });

  it("leaves other dishes alone and rejects a bad name or too many ingredients", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    await addDish(db, m.id, "ב", "שום");
    const [a, b] = (await getMeal(db, m.id))!.dishes;
    expect(await updateDish(db, m.id, a.id, "   ", "x")).toEqual({ ok: false, error: ERRORS.dish });
    expect(await updateDish(db, m.id, a.id, "ש".repeat(500), "x")).toEqual({ ok: false, error: ERRORS.dish });
    const many = Array.from({ length: MAX_INGREDIENTS + 1 }, (_, i) => `מרכיב ${i}`).join(",");
    expect(await updateDish(db, m.id, a.id, "א", many)).toEqual({ ok: false, error: ERRORS.ingredients });
    await updateDish(db, m.id, a.id, "אא", "בצל");
    expect((await getMeal(db, m.id))!.dishes.map((d) => d.name)).toEqual(["אא", b.name]);
  });
});

describe("remove a dish with undo", () => {
  it("brings the dish back in its place, with the list lines", async () => {
    const db = getDb();
    const m = await newMeal();
    for (const n of ["א", "ב", "ג"]) await addDish(db, m.id, n, `${n}-רכיב`);
    const [, b] = (await getMeal(db, m.id))!.dishes;
    const offer = await removeDishWithUndo(db, m.id, b.id, "me@x.com", NOW);
    expect(offer?.text).toBe("הוסרה: ב");
    expect((await getMeal(db, m.id))!.dishes.map((d) => d.name)).toEqual(["א", "ג"]);
    expect(await oneOffs()).toHaveLength(2);
    expect(await undoRemoveDish(db, offer!.undoId, "me@x.com", NOW)).toBe(true);
    expect((await getMeal(db, m.id))!.dishes.map((d) => d.name)).toEqual(["א", "ב", "ג"]);
    // Undo puts back the dish's shopping line too, with no extra tap.
    expect(await oneOffs()).toHaveLength(3);
    expect(await confirmMealList(db, m.id, NOW)).toBe(0);
    // One undo per record.
    expect(await undoRemoveDish(db, offer!.undoId, "me@x.com", NOW)).toBe(false);
  });

  it("restores every line of a dish with several ingredients, and keeps other lines", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "חלה", "קמח 1 ק״ג, שמרים, סוכר");
    await addDish(db, m.id, "סלט", "מלפפון");
    const [challah] = (await getMeal(db, m.id))!.dishes;
    const offer = await removeDishWithUndo(db, m.id, challah.id, "me@x.com", NOW);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["מלפפון"]);
    await undoRemoveDish(db, offer!.undoId, "me@x.com", NOW);
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["מלפפון", "סוכר", "קמח", "שמרים"].sort());
  });

  it("undoes an old record that has no saved lines", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDishOnly(db, m.id, "א", "בצל");
    const [a] = (await getMeal(db, m.id))!.dishes;
    const offer = await removeDishWithUndo(db, m.id, a.id, "me@x.com", NOW);
    await db.repo<{ id: string; listed?: string[] }>("meals-trash").update(offer!.undoId, { listed: undefined });
    expect(await undoRemoveDish(db, offer!.undoId, "me@x.com", NOW)).toBe(true);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("does nothing for a missing meal or dish", async () => {
    const db = getDb();
    const m = await newMeal();
    expect(await removeDishWithUndo(db, "nope", "x", "me", NOW)).toBeUndefined();
    expect(await removeDishWithUndo(db, m.id, "nope", "me", NOW)).toBeUndefined();
  });

  it("refuses another person, a late undo and a made-up id", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "");
    const [a] = (await getMeal(db, m.id))!.dishes;
    const offer = (await removeDishWithUndo(db, m.id, a.id, "me", NOW))!;
    expect(await undoRemoveDish(db, offer.undoId, "other", NOW)).toBe(false);
    expect(await undoRemoveDish(db, "nope", "me", NOW)).toBe(false);
    expect(await undoRemoveDish(db, offer.undoId, "me", new Date(NOW.getTime() + 31_000))).toBe(false);
    expect((await getMeal(db, m.id))!.dishes).toHaveLength(0);
  });

  it("does not put a dish twice, and an undo of a deleted meal does nothing", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "");
    const [a] = (await getMeal(db, m.id))!.dishes;
    const offer = (await removeDishWithUndo(db, m.id, a.id, "me", NOW))!;
    // Same dish id is already back (e.g. restored by other means): no duplicate.
    await getDb().repo<typeof m>("meals").mutate(m.id, (x) => ({ dishes: [...x.dishes, a] }));
    expect(await undoRemoveDish(db, offer.undoId, "me", NOW)).toBe(false);
    expect((await getMeal(db, m.id))!.dishes).toHaveLength(1);

    const offer2 = (await removeDishWithUndo(db, m.id, a.id, "me", NOW))!;
    await getDb().repo("meals").delete(m.id);
    expect(await undoRemoveDish(db, offer2.undoId, "me", NOW)).toBe(false);
  });

  it("an undo id of a deleted meal is not a dish undo", async () => {
    const db = getDb();
    const m = await newMeal();
    const offer = (await deleteMealWithUndo(db, m.id, "me", NOW))!;
    expect(await undoRemoveDish(db, offer.undoId, "me", NOW)).toBe(false);
  });

  it("puts the dish at the end when the meal got shorter", async () => {
    const db = getDb();
    const m = await newMeal();
    for (const n of ["א", "ב", "ג"]) await addDish(db, m.id, n, "");
    const dishes = (await getMeal(db, m.id))!.dishes;
    const offer = (await removeDishWithUndo(db, m.id, dishes[2].id, "me", NOW))!;
    await getDb().repo<typeof m>("meals").mutate(m.id, () => ({ dishes: [dishes[0]] }));
    expect(await undoRemoveDish(db, offer.undoId, "me", NOW)).toBe(true);
    expect((await getMeal(db, m.id))!.dishes.map((d) => d.name)).toEqual(["א", "ג"]);
  });
});

describe("delete a meal with undo", () => {
  it("takes the meal and its list lines away, and undo brings both back with the same id", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל, שום");
    const offer = await deleteMealWithUndo(db, m.id, "me", NOW);
    expect(offer?.text).toBe("נמחקה: ארוחת שישי");
    expect(await getMeal(db, m.id)).toBeUndefined();
    expect(await oneOffs()).toHaveLength(0);
    expect(await undoDeleteMeal(db, offer!.undoId, "me", NOW)).toBe(true);
    const back = await getMeal(db, m.id);
    expect(back?.name).toBe("ארוחת שישי");
    expect(back?.dishes.map((d) => d.name)).toEqual(["א"]);
    expect(await oneOffs()).toHaveLength(2);
    expect(await undoDeleteMeal(db, offer!.undoId, "me", NOW)).toBe(false);
  });

  it("does nothing for a missing meal; refuses another person, a late undo, and a dish record", async () => {
    const db = getDb();
    expect(await deleteMealWithUndo(db, "nope", "me", NOW)).toBeUndefined();
    const m = await newMeal();
    await addDish(db, m.id, "א", "");
    const [a] = (await getMeal(db, m.id))!.dishes;
    const dishOffer = (await removeDishWithUndo(db, m.id, a.id, "me", NOW))!;
    expect(await undoDeleteMeal(db, dishOffer.undoId, "me", NOW)).toBe(false);
    const offer = (await deleteMealWithUndo(db, m.id, "me", NOW))!;
    expect(await undoDeleteMeal(db, offer.undoId, "other", NOW)).toBe(false);
    expect(await undoDeleteMeal(db, offer.undoId, "me", new Date(NOW.getTime() + 31_000))).toBe(false);
    expect(await getMeal(db, m.id)).toBeUndefined();
  });

  it("clears old trash on the next delete", async () => {
    const db = getDb();
    const m1 = await newMeal();
    const first = (await deleteMealWithUndo(db, m1.id, "me", NOW))!;
    const m2 = await newMeal();
    await deleteMealWithUndo(db, m2.id, "me", new Date(NOW.getTime() + 2 * 3600_000));
    expect(await getDb().repo("meals-trash").get(first.undoId)).toBeUndefined();
  });
});
