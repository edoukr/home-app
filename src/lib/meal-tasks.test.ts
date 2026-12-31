import { beforeEach, describe, expect, it } from "vitest";
import { choreSub, getChore, loadChores, mealChore, pickToday, seedChores, type Chore, type ChoreLog, type MealCard } from "./chores";
import { getDb, resetDb } from "@/lib/db";
import type { Expense } from "@/lib/expenses";
import {
  addDishPrep,
  addHouseDefaults,
  addTask,
  cardId,
  cardsOf,
  showDay,
  COST_ERRORS,
  costText,
  costValue,
  dishesWithoutPrep,
  dueDate,
  HOUSE_DEFAULTS,
  hasAllHouseDefaults,
  hasHouseDefaults,
  isGroup,
  isOver,
  isWhen,
  loadToday,
  MAX_TASKS,
  mealCards,
  mealCategory,
  parseCardId,
  removeTask,
  saveCost,
  taskLine,
  TASK_ERRORS,
  taskViews,
  tickTask,
  untickTask,
} from "./meal-tasks";
import { addDish, addMeal, getMeal, loadMealList, type Meal } from "./meals";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const db = () => getDb();
// 2026-12-11 is a Friday. Thursday noon in Jerusalem (UTC+2) is the day before.
const THURSDAY = Date.parse("2026-12-10T10:00:00Z");
const FRIDAY = Date.parse("2026-12-11T08:00:00Z");
const TUESDAY = Date.parse("2026-12-08T10:00:00Z");
const SATURDAY = Date.parse("2026-12-12T08:00:00Z");
const AFTER = new Date("2026-12-11T20:00:00Z");

async function newMeal(date = "11/12/2026") {
  const r = await addMeal(db(), { name: "ארוחת שישי", date, time: "20:00", guests: "6" }, new Date("2026-12-04T10:00:00Z"));
  if (!r.ok) throw new Error("setup");
  return r.meal;
}

const card = (id: string, done = false): MealCard => ({ id, name: id, mealName: "ארוחה", done });
const plain = (id: string, o: Partial<Chore> = {}): Chore => ({
  id,
  name: id,
  intervalDays: 7,
  lastDoneAt: THURSDAY - 30 * 86_400_000,
  effort: "small",
  minutes: null,
  weekday: null,
  createdAt: 0,
  ...o,
});

describe("words and days", () => {
  it("checks values", () => {
    expect(isWhen("dayBefore")).toBe(true);
    expect(isWhen("x")).toBe(false);
    expect(isGroup("house")).toBe(true);
    expect(isGroup("x")).toBe(false);
  });

  it("finds the day of a task", () => {
    expect(dueDate({ date: "2026-12-11" }, "twoDays")).toBe("2026-12-09");
    expect(dueDate({ date: "2026-12-11" }, "dayBefore")).toBe("2026-12-10");
    expect(dueDate({ date: "2026-12-11" }, "morning")).toBe("2026-12-11");
    expect(dueDate({ date: "2026-12-11" }, "hourBefore")).toBe("2026-12-11");
    expect(taskLine({ date: "2026-12-11" }, { when: "dayBefore" }, "2026-12-01")).toBe("יום לפני · יום ה׳ 10/12");
    const d = { date: "2026-12-18" };
    expect(taskLine(d, { when: "twoDays" }, "2026-12-16")).toBe("יומיים לפני · היום");
    expect(taskLine(d, { when: "dayBefore" }, "2026-12-16")).toBe("יום לפני · מחר");
    expect(taskLine(d, { when: "morning" }, "2026-12-16")).toBe("בבוקר · יום ו׳");
    expect(taskLine(d, { when: "morning" }, "2026-12-19")).toBe("בבוקר · אתמול");
    // Saturday 26/12/2026: next week's days show the date, and the year when it is not this year.
    const f = { date: "2027-01-01" };
    expect(taskLine(f, { when: "twoDays" }, "2026-12-26")).toBe("יומיים לפני · יום ד׳ 30/12");
    expect(taskLine(f, { when: "dayBefore" }, "2026-12-26")).toBe("יום לפני · יום ה׳ 31/12");
    expect(taskLine(f, { when: "morning" }, "2026-12-26")).toBe("בבוקר · יום ו׳ 01/01/2027");
    // Sunday 20/12: Wednesday 23/12 and Saturday 26/12 are this week; Sunday 27/12 is next week.
    expect(taskLine({ date: "2026-12-23" }, { when: "morning" }, "2026-12-20")).toBe("בבוקר · יום ד׳");
    expect(taskLine({ date: "2026-12-26" }, { when: "morning" }, "2026-12-20")).toBe("בבוקר · יום ש׳");
    expect(taskLine({ date: "2026-12-27" }, { when: "morning" }, "2026-12-20")).toBe("בבוקר · יום א׳ 27/12");
    expect(taskLine(d, { when: "morning" }, "2026-12-30")).toBe("בבוקר · יום ו׳ 18/12");
  });

  it("builds and reads card ids", () => {
    expect(cardId("m1", "t1")).toBe("meal:m1:t1");
    expect(parseCardId("meal:m1:t1")).toEqual({ mealId: "m1", taskId: "t1" });
    expect(parseCardId("starter-1")).toBeUndefined();
  });

  it("lists tasks of a group, earliest day first, also for old meals", () => {
    expect(taskViews({ date: "2026-12-11" }, "prep")).toEqual([]);
    const base = { doneAt: null, linked: null, group: "prep" as const };
    const tasks = [
      { ...base, id: "a", name: "א", when: "morning" as const },
      { ...base, id: "b", name: "ב", when: "twoDays" as const, doneAt: 5 },
      { ...base, id: "c", name: "ג", when: "dayBefore" as const, group: "house" as const },
    ];
    expect(taskViews({ date: "2026-12-11", tasks }, "prep", "2026-12-01")).toEqual([
      { id: "b", name: "ב", line: "יומיים לפני · יום ד׳ 09/12", done: true, group: "prep" },
      { id: "a", name: "א", line: "בבוקר · יום ו׳ 11/12", done: false, group: "prep" },
    ]);
  });
});

describe("changing tasks", () => {
  it("adds one with a name and a time", async () => {
    const meal = await newMeal();
    expect(await addTask(db(), meal.id, "  לקנות   פרחים ", "dayBefore", "prep")).toEqual({ ok: true });
    expect((await getMeal(db(), meal.id))?.tasks).toMatchObject([{ name: "לקנות פרחים", when: "dayBefore", group: "prep", doneAt: null }]);
  });

  it("refuses a bad name, time, group or meal", async () => {
    const meal = await newMeal();
    expect(await addTask(db(), meal.id, " ", "dayBefore", "prep")).toEqual({ ok: false, error: TASK_ERRORS.name });
    expect(await addTask(db(), meal.id, "x".repeat(81), "dayBefore", "prep")).toEqual({ ok: false, error: TASK_ERRORS.name });
    expect(await addTask(db(), meal.id, "x", "never", "prep")).toEqual({ ok: false, error: TASK_ERRORS.when });
    expect(await addTask(db(), meal.id, "x", "morning", "attic")).toEqual({ ok: false, error: TASK_ERRORS.when });
    expect(await addTask(db(), "nope", "x", "morning", "prep")).toEqual({ ok: false, error: TASK_ERRORS.name });
  });

  it("keeps a name once per group", async () => {
    const meal = await newMeal();
    await addTask(db(), meal.id, "פרחים", "morning", "prep");
    await addTask(db(), meal.id, "פרחים", "dayBefore", "prep");
    await addTask(db(), meal.id, "פרחים", "dayBefore", "house");
    expect((await getMeal(db(), meal.id))?.tasks).toHaveLength(2);
  });

  it("stops at the limit", async () => {
    const meal = await newMeal();
    for (let i = 0; i < MAX_TASKS; i++) await addTask(db(), meal.id, `משימה ${i}`, "morning", "prep");
    expect(await addTask(db(), meal.id, "עוד אחת", "morning", "prep")).toEqual({ ok: false, error: TASK_ERRORS.tasks });
    expect((await getMeal(db(), meal.id))?.tasks).toHaveLength(MAX_TASKS);
  });

  it("makes a prep line from a dish in one tap, once", async () => {
    const meal = await newMeal();
    await addDish(db(), meal.id, "חומוס", "טחינה");
    const dish = (await getMeal(db(), meal.id))!.dishes[0];
    expect(await addDishPrep(db(), meal.id, dish.id)).toEqual({ ok: true });
    expect(await addDishPrep(db(), meal.id, dish.id)).toEqual({ ok: true });
    expect((await getMeal(db(), meal.id))?.tasks).toMatchObject([{ name: "חומוס", group: "prep", when: "morning" }]);
    expect(await addDishPrep(db(), meal.id, "nope")).toEqual({ ok: false, error: TASK_ERRORS.name });
    expect(await addDishPrep(db(), "nope", "x")).toEqual({ ok: false, error: TASK_ERRORS.name });
  });

  it("adds the house defaults, once, and removes a task", async () => {
    const meal = await newMeal();
    expect(await addHouseDefaults(db(), meal.id)).toEqual({ ok: true });
    expect(await addHouseDefaults(db(), meal.id)).toEqual({ ok: true });
    const tasks = (await getMeal(db(), meal.id))!.tasks!;
    expect(tasks.map((t) => [t.name, t.when])).toEqual(HOUSE_DEFAULTS.map((d) => [d.name, d.when]));
    await removeTask(db(), meal.id, tasks[0].id);
    expect((await getMeal(db(), meal.id))!.tasks).toHaveLength(3);
  });
});

describe("cards in שירות", () => {
  it("shows a task on its own day only, with the meal name", async () => {
    const meal = await newMeal();
    await addTask(db(), meal.id, "מגבות", "dayBefore", "house");
    await addTask(db(), meal.id, "פרחים", "morning", "prep");
    expect(await mealCards(db(), TUESDAY)).toEqual([]);
    expect(await mealCards(db(), THURSDAY)).toMatchObject([{ name: "מגבות", mealName: "ארוחת שישי", done: false }]);
    // The open task of the day before is carried, not lost.
    expect((await mealCards(db(), FRIDAY)).map((c) => c.name)).toEqual(["מגבות", "פרחים"]);
  });

  it("orders by meal time, and skips meals with no tasks", async () => {
    const late = await newMeal();
    const early = await addMeal(db(), { name: "ארוחת צהריים", date: "11/12/2026", time: "13:00", guests: "2" });
    await newMeal("12/12/2026");
    if (!early.ok) throw new Error("setup");
    await addTask(db(), late.id, "ב", "morning", "prep");
    await addTask(db(), early.meal.id, "א", "morning", "prep");
    expect((await mealCards(db(), FRIDAY)).map((c) => c.name)).toEqual(["א", "ב"]);
  });

  it("goes first in the three cards, with the rest counted as more", async () => {
    const chores = [plain("a"), plain("b")];
    const today = pickToday(chores, [], THURSDAY, [card("m1"), card("m2")]);
    expect(today.cards.map((c) => c.chore.id)).toEqual(["m1", "m2", "a"]);
    expect(today.more).toBe(1);
    const many = pickToday(chores, [], THURSDAY, [card("m1"), card("m2"), card("m3"), card("m4")]);
    expect(many.cards.map((c) => c.chore.id)).toEqual(["m1", "m2", "m3"]);
    expect(many.more).toBe(3);
  });

  it("does not offer a chore twice when a meal task has its name", () => {
    const today = pickToday([plain("שירותים"), plain("b")], [], THURSDAY, [{ ...card("m1"), name: " שירותים" }]);
    expect(today.cards.map((c) => c.chore.id)).toEqual(["m1", "b"]);
    expect(today.more).toBe(0);
  });

  it("makes room for a fixed-day chore and a done card behind the meal tasks", async () => {
    const monday = Date.parse("2026-12-07T10:00:00Z");
    const fixed = [plain("f1", { weekday: 1 }), plain("f2", { weekday: 1 })];
    const withFixed = pickToday(fixed, [], monday, [card("m1"), card("m2")]);
    expect(withFixed.cards.map((c) => c.chore.id)).toEqual(["m1", "m2", "f1"]);
    const doneLog: ChoreLog = { id: "l", choreId: "x", doneAt: monday, by: "a", card: true };
    const withDone = pickToday([plain("x")], [doneLog], monday, [card("m1")]);
    expect(withDone.cards.map((c) => [c.chore.id, c.done])).toEqual([["m1", false], ["x", true]]);
  });

  it("shows on Shabbat too, and is clear once all are done", async () => {
    expect(pickToday([plain("a")], [], SATURDAY)).toEqual({ cards: [], more: 0, allClear: true, shabbat: true, paused: false, empty: false });
    const open = pickToday([plain("a")], [], SATURDAY, [card("m1"), card("m2", true)]);
    expect(open.cards.map((c) => [c.chore.id, c.done])).toEqual([["m1", false], ["m2", true]]);
    expect(open.allClear).toBe(false);
    expect(pickToday([], [], SATURDAY, [card("m1", true)]).allClear).toBe(true);
    expect(pickToday([], [], SATURDAY, [card("a"), card("b"), card("c"), card("d")]).more).toBe(1);
  });

  it("looks like a chore whose small line is the meal name", () => {
    const chore = mealChore(card("m1"));
    expect(chore).toMatchObject({ id: "m1", kind: "meal", mealName: "ארוחה" });
    expect(choreSub(chore)).toBe("ארוחה");
  });

  it("loads with the meal tasks first", async () => {
    const meal = await newMeal();
    await addTask(db(), meal.id, "מגבות", "dayBefore", "house");
    const data = await loadToday(db(), THURSDAY);
    expect(data.today.cards[0].chore.name).toBe("מגבות");
    expect((await loadChores(db(), THURSDAY)).today.cards.map((c) => c.chore.name)).not.toContain("מגבות");
  });
});

describe("ticking", () => {
  async function withTask(name: string) {
    const meal = await newMeal();
    await addTask(db(), meal.id, name, "dayBefore", "house");
    const task = (await getMeal(db(), meal.id))!.tasks![0];
    return { meal, task };
  }

  it("ticks and unticks, and the card follows", async () => {
    const { meal, task } = await withTask("מגבות");
    await addTask(db(), meal.id, "עוד אחת", "dayBefore", "house");
    expect(await tickTask(db(), meal.id, task.id, "a@x.com", THURSDAY)).toMatchObject({ previous: null });
    expect((await mealCards(db(), THURSDAY)).map((c) => c.done)).toEqual([true, false]);
    expect((await mealCards(db(), THURSDAY))[0].done).toBe(true);
    expect(taskViews((await getMeal(db(), meal.id))!, "house")[0].done).toBe(true);
    expect((await db().repo<ChoreLog>("chore-log").list())).toMatchObject([{ choreId: cardId(meal.id, task.id), card: true, by: "a@x.com" }]);
    expect(await tickTask(db(), meal.id, task.id, "a@x.com", THURSDAY)).toBeUndefined();

    expect(await untickTask(db(), meal.id, task.id)).toBe(true);
    expect((await mealCards(db(), THURSDAY))[0].done).toBe(false);
    expect(await db().repo<ChoreLog>("chore-log").list()).toEqual([]);
    expect(await untickTask(db(), meal.id, task.id)).toBe(false);
  });

  it("marks a log as a card only on its day", async () => {
    const { meal, task } = await withTask("מגבות");
    await tickTask(db(), meal.id, task.id, "a@x.com", TUESDAY);
    expect(await db().repo<ChoreLog>("chore-log").list()).toMatchObject([{ card: false }]);
  });

  it("ignores an unknown meal or task", async () => {
    const { meal } = await withTask("מגבות");
    expect(await tickTask(db(), "nope", "x", "a")).toBeUndefined();
    expect(await tickTask(db(), meal.id, "nope", "a")).toBeUndefined();
    expect(await untickTask(db(), "nope", "x")).toBe(false);
    expect(await untickTask(db(), meal.id, "nope")).toBe(false);
  });

  it("ticks a chore with the same name, and puts it back on untick", async () => {
    await seedChores(db(), THURSDAY);
    const { meal, task } = await withTask("שירותים");
    const before = (await getChore(db(), "starter-7"))!.lastDoneAt;
    await tickTask(db(), meal.id, task.id, "a@x.com", THURSDAY);
    expect((await getChore(db(), "starter-7"))!.lastDoneAt).toBe(THURSDAY);
    await untickTask(db(), meal.id, task.id);
    expect((await getChore(db(), "starter-7"))!.lastDoneAt).toBe(before);
    expect((await db().repo<ChoreLog>("chore-log").list())).toEqual([]);
  });

  it("does not match fixed-day or special chores, and survives a missing log", async () => {
    await db().repo<Chore>("chores").set("fixed", { ...plain("fixed"), name: "מגבות", weekday: 1 });
    await db().repo<Chore>("chores").set("order", { ...plain("order"), name: "מגבות", kind: "order" });
    const { meal, task } = await withTask("מגבות");
    await tickTask(db(), meal.id, task.id, "a@x.com", THURSDAY);
    expect((await getChore(db(), "fixed"))!.lastDoneAt).not.toBe(THURSDAY);
    await db().repo<ChoreLog>("chore-log").delete(cardId(meal.id, task.id));
    for (const l of await db().repo<ChoreLog>("chore-log").list()) await db().repo<ChoreLog>("chore-log").delete(l.id);
    expect(await untickTask(db(), meal.id, task.id)).toBe(true);
  });
});

describe("cost", () => {
  const expenses = () => db().repo<Expense>("expenses").list();

  it("knows when the meal is over", async () => {
    const meal = await newMeal();
    expect(isOver(meal, new Date("2026-12-11T17:00:00Z"))).toBe(false);
    expect(isOver(meal, AFTER)).toBe(true);
  });

  it("reads the category from settings, else groceries", async () => {
    expect(await mealCategory(db())).toBe("מכולת");
    await db().repo("settings").set("household", { mealCategory: "בילויים" });
    expect(await mealCategory(db())).toBe("בילויים");
    await db().repo("settings").set("household", { mealCategory: "מזון" });
    expect(await mealCategory(db())).toBe("מכולת");
    await db().repo("settings").set("household", { mealCategory: 4 });
    expect(await mealCategory(db())).toBe("מכולת");
  });

  it("saves the amount as an expense, paid by who saved", async () => {
    const meal = await newMeal();
    expect(await saveCost(db(), meal.id, "a@x.com", "450.5", AFTER)).toEqual({ ok: true });
    expect(await expenses()).toMatchObject([{ amount: 45050, category: "מכולת", note: "ארוחת שישי", paidBy: "a@x.com", date: "2026-12-11" }]);
    const saved = (await getMeal(db(), meal.id))!;
    expect(saved.cost).toBe(45050);
    expect(costText(saved)).toBe("עלתה ₪450.50");
    expect(costValue(saved)).toBe("450.5");
    expect((await loadMealList(db(), AFTER)).past[0].cost).toBe("₪450.50");
  });

  it("changes the same expense when saved again, and makes a new one if it was deleted", async () => {
    const meal = await newMeal();
    await saveCost(db(), meal.id, "a@x.com", "300", AFTER);
    await saveCost(db(), meal.id, "b@x.com", "320", AFTER);
    expect(await expenses()).toMatchObject([{ amount: 32000, paidBy: "a@x.com" }]);
    await db().repo<Expense>("expenses").delete((await getMeal(db(), meal.id))!.expenseId!);
    await saveCost(db(), meal.id, "b@x.com", "330", AFTER);
    expect(await expenses()).toMatchObject([{ amount: 33000, paidBy: "b@x.com" }]);
  });

  it("refuses before the meal, a bad amount and an unknown meal, and saves nothing", async () => {
    const meal = await newMeal();
    expect(await saveCost(db(), meal.id, "a", "100", new Date("2026-12-10T10:00:00Z"))).toEqual({ ok: false, error: COST_ERRORS.early });
    expect(await saveCost(db(), meal.id, "a", "abc", AFTER)).toEqual({ ok: false, error: COST_ERRORS.amount });
    expect(await saveCost(db(), "nope", "a", "100", AFTER)).toEqual({ ok: false, notFound: true });
    expect(await expenses()).toEqual([]);
  });

  it("has no text for a meal without a cost", () => {
    const meal = { cost: undefined } as Pick<Meal, "cost">;
    expect(costText(meal)).toBe("");
    expect(costValue(meal)).toBe("");
  });
});

describe("dishesWithoutPrep", () => {
  const task = (name: string, group: "prep" | "house") => ({ id: name, name, when: "morning" as const, group, doneAt: null, linked: null });
  const dishes = [{ name: "חומוס" }, { name: "סלט" }];
  it.each([
    ["no tasks field", undefined, ["חומוס", "סלט"]],
    ["a prep task with the dish name", [task("חומוס", "prep")], ["סלט"]],
    ["spaces around the name", [task(" סלט ", "prep")], ["חומוס"]],
    ["same name in the house group does not count", [task("חומוס", "house")], ["חומוס", "סלט"]],
    ["all dishes have prep", [task("חומוס", "prep"), task("סלט", "prep")], []],
  ])("%s", (_n, tasks, names) => {
    expect(dishesWithoutPrep({ dishes, tasks }).map((d) => d.name)).toEqual(names);
  });
});

describe("hasAllHouseDefaults", () => {
  it.each([
    ["none", [], false],
    ["one default", [{ name: "שואב אבק" }], false],
    ["all defaults", HOUSE_DEFAULTS.map((d) => ({ name: d.name })), true],
    ["all plus a custom task", [...HOUSE_DEFAULTS.map((d) => ({ name: d.name })), { name: "מרפסת" }], true],
  ])("%s", (_n, tasks, expected) => {
    expect(hasAllHouseDefaults(tasks)).toBe(expected);
  });
});

describe("hasHouseDefaults", () => {
  it.each([
    ["none", [], false],
    ["only a custom task", [{ name: "לסדר מרפסת" }], false],
    ["one default", [{ name: "שואב אבק" }], true],
    ["all defaults", HOUSE_DEFAULTS.map((d) => ({ name: d.name })), true],
  ])("%s", (_n, tasks, expected) => {
    expect(hasHouseDefaults(tasks)).toBe(expected);
  });
});

describe("a task whose day already passed", () => {
  const meal = { date: "2027-01-01" };
  it.each([
    ["2026-12-31", "twoDays", "2026-12-31"],
    ["2027-01-01", "dayBefore", "2027-01-01"],
    ["2027-01-01", "twoDays", "2027-01-01"],
    ["2026-12-30", "twoDays", "2026-12-30"],
    ["2026-12-31", "dayBefore", "2026-12-31"],
    ["2026-12-29", "twoDays", "2026-12-30"],
    ["2027-01-02", "morning", "2027-01-01"],
  ] as const)("today %s, %s: shows on %s", (today, when, expected) => {
    expect(showDay(meal, { when, doneAt: null }, today)).toBe(expected);
  });
  it("a ticked task keeps its own day", () => {
    expect(showDay(meal, { when: "twoDays", doneAt: 5 }, "2026-12-31")).toBe("2026-12-30");
  });
  it("says היום in the row, never אתמול", () => {
    expect(taskLine(meal, { when: "twoDays" }, "2026-12-31")).toBe("יומיים לפני · היום");
    expect(taskLine(meal, { when: "twoDays", doneAt: 5 }, "2026-12-31")).toBe("יומיים לפני · אתמול");
  });
  it("stays on the cards until the meal day is over, then leaves", () => {
    const m = {
      id: "m",
      name: "ארוחת שישי",
      date: "2027-01-01",
      time: "19:30",
      tasks: [{ id: "t", name: "להפשיר עוף", when: "twoDays", group: "prep", doneAt: null, linked: null }],
    } as unknown as Meal;
    const at = (iso: string) => new Date(iso).getTime();
    expect(cardsOf([m], at("2026-12-31T10:00:00+02:00")).map((c) => c.name)).toEqual(["להפשיר עוף"]);
    expect(cardsOf([m], at("2027-01-01T10:00:00+02:00")).map((c) => c.name)).toEqual(["להפשיר עוף"]);
    expect(cardsOf([m], at("2027-01-02T10:00:00+02:00"))).toEqual([]);
  });
});
