import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { todayIso } from "@/lib/expenses";
import { addItem, type Item } from "@/lib/inventory";
import { loadSections, ONE_OFFS, type OneOff } from "@/lib/shopping";
import {
  addDish as addDishOnly,
  addMeal,
  addToListText,
  confirmMealList,
  onListLinkText,
  chipText,
  copyDishes,
  deleteMeal,
  ERRORS,
  getMeal,
  guestsText,
  ingredientRows,
  inStock,
  loadHomeMeal,
  loadMealList,
  loadMealPage,
  MAX_DISHES,
  MAX_INGREDIENTS,
  mealLine,
  normalizeName,
  parseDateInput,
  parseIngredients,
  pantryFor,
  pantryMealNames,
  pantryMealNeeds,
  pantryText,
  parseTimeInput,
  removeDish,
  splitMeals,
  statusText,
  syncShopping,
  timeOf,
  toggleIngredient,
  updateMeal,
  validateMeal,
  dateError,
  timeError,
  type Meal,
} from "./meals";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
  // "Now" is before the meal dates used below.
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-04T10:00:00Z") });
});

afterEach(() => vi.useRealTimers());

const input = { name: "ארוחת שישי", date: "11/12/2026", time: "20:00", guests: "8" };
const oneOffs = () => getDb().repo<OneOff>(ONE_OFFS).list();
const pantry = (name: string) => addItem(getDb(), { name, place: "מזווה", category: "אחר", amount: "2", want: "1" });

/** A dish, then the person taps "הוספה לרשימה": the old tests below look at the list after that. */
async function addDish(...args: Parameters<typeof addDishOnly>) {
  const r = await addDishOnly(...args);
  await confirmMealList(args[0], args[1]);
  return r;
}

async function newMeal(o: Partial<typeof input> = {}) {
  const r = await addMeal(getDb(), { ...input, ...o }, new Date("2026-12-04T10:00:00Z"));
  if (!r.ok) throw new Error("setup");
  return r.meal;
}

describe("parsing", () => {
  it("normalizes names", () => {
    expect(normalizeName("  Tomato  ")).toBe("tomato");
    expect(normalizeName("שֶׁמֶן זית")).toBe("שמן זית");
    expect(normalizeName('חלב 3%, "טרי"')).toBe("חלב 3% טרי");
    expect(normalizeName("...")).toBe("");
  });
  it("parses dates", () => {
    expect(parseDateInput("11/12/2026")).toBe("2026-12-11");
    expect(parseDateInput(" 1.2.26 ")).toBe("2026-02-01");
    expect(parseDateInput("5-3-2027")).toBe("2027-03-05");
    expect(parseDateInput("31/02/2026")).toBe("");
    expect(parseDateInput("2026-12-11")).toBe("");
    expect(parseDateInput("")).toBe("");
  });
  it("parses digits-only dates from the iPhone keypad", () => {
    expect(parseDateInput("01012027")).toBe("2027-01-01");
    expect(parseDateInput("010127")).toBe("2027-01-01");
    expect(parseDateInput("1 1 2027")).toBe("2027-01-01");
    expect(parseDateInput("0101")).toMatch(/^\d{4}-01-01$/);
    expect(parseDateInput("0101") >= todayIso(new Date())).toBe(true);
    expect(dateError("31022027")).toBe("אין 31 בפברואר");
    expect(dateError("0113")).toBe("התאריך לא קיים");
  });
  it("parses times", () => {
    expect(parseTimeInput("20:00")).toBe("20:00");
    expect(parseTimeInput("8:30")).toBe("08:30");
    expect(parseTimeInput("2000")).toBe("20:00");
    expect(parseTimeInput("24:00")).toBe("");
    expect(parseTimeInput("12:60")).toBe("");
    expect(parseTimeInput("8")).toBe("");
    expect(parseTimeInput("")).toBe("");
  });
  it("splits ingredients by line or comma, drops empty and repeated", () => {
    expect(parseIngredients("עגבניות, בצל\nשום  \n\n בצל ,,")).toEqual(["עגבניות", "בצל", "שום"]);
    expect(parseIngredients("")).toEqual([]);
  });
});

describe("date and time errors", () => {
  it.each([
    ["31/02/2026", "אין 31 בפברואר"],
    ["31.4.26", "אין 31 באפריל"],
    ["0/5/2026", "התאריך לא קיים"],
    ["5/13/2026", "התאריך לא קיים"],
    ["32/12/2026", "אין 32 בדצמבר"],
    ["מחר", ERRORS.date],
    ["", ERRORS.date],
    ["2026-12-11", ERRORS.date],
  ])("date %s", (text, msg) => expect(dateError(text)).toBe(msg));
  it.each([
    ["25:00", "אין שעה 25:00"],
    ["2575", "אין שעה 25:75"],
    ["8:75", "אין שעה 08:75"],
    ["20:60", "אין שעה 20:60"],
    ["8", ERRORS.time],
    ["ערב", ERRORS.time],
    ["", ERRORS.time],
  ])("time %s", (text, msg) => expect(timeError(text)).toBe(msg));
});

describe("validateMeal", () => {
  it("accepts a good meal", () => {
    expect(validateMeal({ ...input, name: "  ארוחת   שישי " })).toEqual({
      ok: true,
      value: { name: "ארוחת שישי", date: "2026-12-11", time: "20:00", guests: 8 },
    });
  });
  it("names every wrong field", () => {
    expect(validateMeal({ name: " ", date: "x", time: "y", guests: "0" })).toEqual({
      ok: false,
      errors: { name: ERRORS.name, date: ERRORS.date, time: ERRORS.time, guests: ERRORS.guests },
    });
    expect(validateMeal({ ...input, name: "א".repeat(81), guests: "100" })).toMatchObject({ ok: false, errors: { name: ERRORS.name, guests: ERRORS.guests } });
    expect(validateMeal({ ...input, date: "31/02/2026", time: "25:00" })).toMatchObject({
      errors: { date: "אין 31 בפברואר", time: "אין שעה 25:00" },
    });
    expect(validateMeal({ ...input, guests: "abc" })).toMatchObject({ ok: false, errors: { guests: ERRORS.guests } });
  });
});

describe("texts", () => {
  it("formats", () => {
    expect(guestsText(1)).toBe("אדם אחד");
    expect(guestsText(8)).toBe("8 אנשים");
    expect(mealLine({ date: "2026-12-11", time: "20:00", guests: 8 }, "2026-12-04")).toBe("יום ו׳ 11/12 · 20:00 · 8 אנשים");
    expect(mealLine({ date: "2026-12-30", time: "20:00", guests: 8 }, "2026-12-21")).toBe("יום ד׳ 30/12 · 20:00 · 8 אנשים");
    expect(mealLine({ date: "2026-12-04", time: "20:00", guests: 1 }, "2026-12-04")).toBe("היום · 20:00 · אדם אחד");
    expect(addToListText(3)).toBe("הוספה לרשימה (3)");
    expect(onListLinkText(3)).toBe("ברשימה (3)");
  });
  it("timeOf is 24h in Jerusalem", () => {
    expect(timeOf(new Date("2026-12-04T18:05:00Z"))).toBe("20:05");
    expect(timeOf(new Date("2026-12-04T22:30:00Z"))).toBe("00:30");
  });
});

const meal = (id: string, date: string, time: string, o: Partial<Meal> = {}): Meal => ({
  id, name: id, date, time, guests: 2, dishes: [], overrides: {}, createdAt: "x", ...o,
});

describe("splitMeals", () => {
  it("upcoming soonest first, past latest first, by Jerusalem time", () => {
    const now = new Date("2026-12-04T18:00:00Z"); // 20:00 on 04/12
    const all = [
      meal("late", "2026-12-20", "19:00"),
      meal("soon", "2026-12-05", "10:00"),
      meal("now", "2026-12-04", "20:00"),
      meal("earlier", "2026-12-04", "19:59"),
      meal("old", "2026-11-01", "20:00"),
      meal("old2", "2026-11-01", "20:00"),
    ];
    const r = splitMeals(all, now);
    expect(r.upcoming.map((m) => m.id)).toEqual(["now", "soon", "late"]);
    expect(r.past.map((m) => m.id)).toEqual(["earlier", "old2", "old"]);
  });
});

describe("pantry matching", () => {
  const item = (name: string, o: Partial<Item> = {}) => ({ id: `id-${name}`, name, counted: true, amount: 1, want: 1, min: o.min ?? o.want ?? 1, unit: "יח׳", state: "have", ...o }) as Item;
  it("inStock", () => {
    expect(inStock(item("a"))).toBe(true);
    expect(inStock(item("a", { amount: 0 }))).toBe(false);
    expect(inStock(item("a", { counted: false, state: "soon", amount: 0 }))).toBe(true);
    expect(inStock(item("a", { counted: false, state: "out" }))).toBe(false);
  });
  it("matches by normalized name, one row per ingredient, override wins", () => {
    const m = meal("m", "2026-12-11", "20:00", {
      dishes: [
        { id: "1", name: "סלט", ingredients: ["עגבניות", "שמן  זית", "בצל"] },
        { id: "2", name: "מרק", ingredients: ["בצל", "מלח"] },
      ],
      overrides: { מלח: "have", עגבניות: "buy" },
    });
    const items = [item("עגבניות"), item("שמן זית"), item("בצל", { amount: 0 }), item("מלח", { amount: 0 })];
    expect(ingredientRows(m, items)).toEqual([
      { key: "עגבניות", name: "עגבניות", inPantry: true, pantry: "יש 1", itemId: "id-עגבניות", status: "buy", need: null, measure: "", missing: null },
      { key: "שמן זית", name: "שמן זית", inPantry: true, pantry: "יש 1", itemId: "id-שמן זית", status: "have", need: null, measure: "", missing: null },
      { key: "בצל", name: "בצל", inPantry: false, pantry: "נגמר", itemId: "id-בצל", status: "buy", need: null, measure: "", missing: null },
      { key: "מלח", name: "מלח", inPantry: false, pantry: "נגמר", itemId: "id-מלח", status: "have", need: null, measure: "", missing: null },
    ]);
  });
  it("a cooking measure only checks that the pantry has the item (#1593)", () => {
    const m = meal("m", "2026-12-11", "20:00", {
      dishes: [
        { id: "1", name: "עוגה", ingredients: ["קמח 2 כוסות", "2 כפות סוכר", "חצי כוס שמן", "1 כוס אורז", "מלח כפית"] },
        { id: "2", name: "עוגייה", ingredients: ["1 כוס קמח"] },
      ],
    });
    const items = [
      item("קמח", { amount: 1 }),
      item("סוכר", { amount: 0 }),
      item("שמן", { counted: false, state: "soon" }),
      item("מלח", { counted: false, state: "have" }),
    ];
    const rows = ingredientRows(m, items);
    expect(rows.map((r) => [r.name, r.pantry, r.status, r.need, r.measure])).toEqual([
      ["קמח", "2 כוסות + 1 כוס · יש", "have", null, "2 כוסות + 1 כוס"],
      ["סוכר", "2 כפות · נגמר", "buy", null, "2 כפות"],
      ["שמן", "0.5 כוס · נגמר בקרוב", "buy", null, "0.5 כוס"],
      ["אורז", "1 כוס", "buy", null, "1 כוס"],
      ["מלח", "1 כפית · יש", "have", null, "1 כפית"],
    ]);
  });
  it("compares a typed amount with the pantry (#556)", () => {
    const m = meal("m", "2026-12-11", "20:00", {
      dishes: [
        { id: "1", name: "שקשוקה", ingredients: ["6 ביצים", "1 ק״ג עגבניות", "2 בצל", "3 מלח", "קמח", "500 גרם סוכר", "4 שום"] },
        { id: "2", name: "עוגה", ingredients: ["2 ביצים", "1 ק״ג בצל"] },
      ],
    });
    const items = [
      item("ביצים", { amount: 1 }),
      item("עגבניות", { amount: 1500, unit: "גרם" }),
      item("בצל", { amount: 5 }),
      item("מלח", { counted: false, state: "have" }),
      item("סוכר", { amount: 2, unit: "ליטר" }),
      item("שום", { amount: 4, want: 9 }),
    ];
    const rows = ingredientRows(m, items);
    expect(rows.map((r) => [r.name, r.pantry, r.status, r.missing, r.need])).toEqual([
      ["ביצים", "צריך 8 · יש 1", "buy", 7, { qty: 8, unit: "יח׳" }],
      ["עגבניות", "צריך 1 ק״ג · יש 1,500 גרם", "have", 0, { qty: 1, unit: "ק״ג" }],
      ["בצל", "צריך 2 · יש 5", "have", 0, { qty: 2, unit: "יח׳" }],
      ["מלח", "צריך 3 · יש", "have", 0, { qty: 3, unit: "יח׳" }],
      ["קמח", "", "buy", null, null],
      ["סוכר", "צריך 500 גרם · יש 2 ליטר", "have", 0, { qty: 500, unit: "גרם" }],
      ["שום", "צריך 4 · יש 4", "have", 0, { qty: 4, unit: "יח׳" }],
    ]);
    expect(statusText(rows[0])).toBe("לקנות 7");
    expect(statusText(rows[1])).toBe("יש");
    expect(statusText({ ...rows[1], status: "buy" })).toBe("לקנות 1 ק״ג");
    expect(statusText(rows[4])).toBe("לקנות");
    // Not in the pantry at all: need it all.
    expect(ingredientRows(m, [])[0]).toMatchObject({ pantry: "צריך 8", missing: 8 });
  });
  it("an amount after the name still finds the pantry item: 'שמן ליטר' is שמן", () => {
    const m = meal("m", "2026-12-11", "20:00", { dishes: [{ id: "1", name: "נרות", ingredients: ["שמן ליטר", "ביצים 6"] }] });
    const rows = ingredientRows(m, [item("שמן", { amount: 0.5, unit: "ליטר" }), item("ביצים", { amount: 2 })]);
    expect(rows.map((r) => [r.name, r.pantry, r.status, r.missing])).toEqual([
      ["שמן", "צריך 1 ליטר · יש 0.5 ליטר", "buy", 0.5],
      ["ביצים", "צריך 6 · יש 2", "buy", 4],
    ]);
  });
  it("shows how much the pantry has, and a low item defaults to לקנות (#370)", () => {
    const m = meal("m", "2026-12-11", "20:00", { dishes: [{ id: "1", name: "שקשוקה", ingredients: ["ביצים", "שמן", "מלח", "פלפל", "חמאה"] }] });
    const items = [
      item("ביצים", { amount: 1, want: 12 }),
      item("שמן", { counted: false, state: "soon" }),
      item("מלח", { counted: false, state: "have" }),
      item("פלפל", { counted: false, state: "out" }),
      item("קמח", { amount: 2, unit: "ק״ג" }),
    ];
    expect(ingredientRows(m, items).map((r) => [r.name, r.pantry, r.status, r.inPantry])).toEqual([
      ["ביצים", "יש 1", "buy", false],
      ["שמן", "נגמר בקרוב", "buy", false],
      ["מלח", "יש", "have", true],
      ["פלפל", "נגמר", "buy", false],
      ["חמאה", "", "buy", false],
    ]);
    expect(pantryText(items[4])).toBe("יש 2 ק״ג");
    // Two pantry items with one name: the first one counts.
    expect(ingredientRows(m, [item("מלח", { counted: false, state: "have" }), item("מלח", { counted: false, state: "out", id: "x" })])[2].pantry).toBe("יש");
  });
  it("pantryMealNames: low pantry items, per upcoming meal", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    const dish = (ing: string[]) => [{ id: "d", name: "x", ingredients: ing }];
    const meals = [
      meal("a", "2026-12-11", "20:00", { name: "ארוחת שישי", dishes: dish(["ביצים", "מלח"]) }),
      meal("b", "2026-12-12", "13:00", { name: "ארוחת שבת", dishes: dish(["ביצים"]) }),
      meal("old", "2026-11-01", "13:00", { name: "ישנה", dishes: dish(["ביצים"]) }),
    ];
    const items = [item("ביצים", { amount: 1, want: 12 }), item("מלח")];
    expect([...pantryMealNames(meals, items, now)]).toEqual([["id-ביצים", ["ארוחת שישי", "ארוחת שבת"]]]);
  });
  it("pantryMealNeeds: adds up what upcoming meals still need, only for items on the list (#1447)", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    const dish = (ing: string[]) => [{ id: "d", name: "x", ingredients: ing }];
    const meals = [
      meal("a", "2026-12-11", "20:00", { name: "ארוחת שישי", dishes: dish(["4 עגבניות", "עגבניות 3", "מלח", "2 ביצים"]) }),
      meal("b", "2026-12-12", "13:00", { name: "ארוחת שבת", dishes: dish(["2 עגבניות", "ביצים"]) }),
      meal("old", "2026-11-01", "13:00", { name: "ישנה", dishes: dish(["9 עגבניות"]) }),
    ];
    const items = [item("עגבניות", { counted: false, state: "out" }), item("מלח", { counted: false, state: "have" }), item("ביצים", { amount: 5 })];
    expect([...pantryMealNeeds(meals, items, now)]).toEqual([["id-עגבניות", { qty: 9, unit: "יח׳" }]]);
    // Ticked "buy" by hand although the pantry covers it: the whole need counts.
    const forced = meal("c", "2026-12-13", "13:00", { name: "ארוחה", dishes: dish(["2 ביצים"]), overrides: { ביצים: "buy" } });
    expect([...pantryMealNeeds([forced], [item("ביצים", { amount: 5, want: 12 })], now)]).toEqual([["id-ביצים", { qty: 2, unit: "יח׳" }]]);
  });
  it("upcoming meals share the pantry: the earliest uses the stock first (#1026)", () => {
    const now = new Date("2026-12-04T10:00:00Z");
    const dish = (ing: string[]) => [{ id: "d", name: "x", ingredients: ing }];
    const fri = meal("fri", "2026-12-18", "20:00", { name: "ארוחת שישי", dishes: dish(["0.8 ק״ג חזה עוף", "1 לימון", "מלח", "2 קמח"]) });
    const thu = meal("thu", "2026-12-17", "20:00", { name: "ערב פסטה", dishes: dish(["1.1 ק״ג חזה עוף", "2 לימון", "מלח", "2 קמח"]) });
    const old = meal("old", "2026-11-01", "13:00", { dishes: dish(["1 ק״ג חזה עוף"]) });
    const items = [
      item("חזה עוף", { amount: 1, unit: "ק״ג" }),
      item("לימון", { amount: 1 }),
      item("מלח", { counted: false, state: "have" }),
      item("קמח", { amount: 500, unit: "גרם" }),
    ];
    const meals = [fri, thu, old];
    const missing = (m: Meal) => ingredientRows(m, pantryFor(m, meals, items, now)).map((r) => [r.name, r.missing]);
    expect(missing(thu)).toEqual([["חזה עוף", 0.1], ["לימון", 1], ["מלח", null], ["קמח", 0]]);
    expect(missing(fri)).toEqual([["חזה עוף", 0.8], ["לימון", 1], ["מלח", null], ["קמח", 0]]);
    // The first meal sees the whole pantry, a meal that is over does too.
    expect(pantryFor(thu, meals, items, now)).toEqual(items);
    expect(pantryFor(old, meals, items, now)).toEqual(items);
    // The pantry itself is not changed.
    expect(items[0].amount).toBe(1);
    expect([...pantryMealNames(meals, [item("חזה עוף", { amount: 1, unit: "ק״ג", want: 2 })], now)]).toEqual([["id-חזה עוף", ["ערב פסטה", "ארוחת שישי"]]]);
  });
  it("a list line adds up across meals and follows an edit of the earlier meal (#1026)", async () => {
    const db = getDb();
    await addItem(db, { name: "חזה עוף", place: "מזווה", category: "אחר", amount: "1", want: "1", unit: "ק״ג" });
    const a = await newMeal({ name: "ארוחת שישי", date: "18/12/2026" });
    const b = await newMeal({ name: "ערב פסטה", date: "17/12/2026" });
    await addDish(db, a.id, "עוף", "0.8 ק״ג חזה עוף");
    const lines = async () => (await oneOffs()).map((o) => [o.mealId === a.id ? "a" : "b", o.name, o.amount]);
    expect(await lines()).toEqual([]);
    await addDish(db, b.id, "עוף", "1.1 ק״ג חזה עוף");
    // The earlier meal now takes the stock: the later one only gets a suggestion until it is sent.
    expect((await oneOffs()).map((o) => o.mealId === a.id)).toEqual([false]);
    await confirmMealList(db, a.id);
    expect((await lines()).sort()).toEqual([["a", "חזה עוף", 0.8], ["b", "חזה עוף", 0.1]]);
    const page = await loadMealPage(db, a.id, new Date("2026-12-04T10:00:00Z"));
    expect(page!.rows[0]).toMatchObject({ status: "buy", missing: 0.8 });
    await removeDish(db, b.id, (await getMeal(db, b.id))!.dishes[0].id);
    expect(await lines()).toEqual([]);
  });
  it("chip", () => {
    expect(chipText(meal("m", "d", "t"), [])).toEqual({ text: "אין מנות", ready: false });
    const m = meal("m", "d", "t", { dishes: [{ id: "1", name: "x", ingredients: ["בצל", "שום"] }] });
    expect(chipText(m, [])).toEqual({ text: "2 לקנות", ready: false });
    expect(chipText(m, [item("בצל"), item("שום")])).toEqual({ text: "הכול מוכן", ready: true });
  });
});

describe("meals", () => {
  it("add, validate, update, delete", async () => {
    const db = getDb();
    expect(await addMeal(db, { ...input, name: "" })).toMatchObject({ ok: false, errors: { name: ERRORS.name } });
    const m = await newMeal();
    expect(await getMeal(db, m.id)).toMatchObject({ name: "ארוחת שישי", date: "2026-12-11", time: "20:00", guests: 8, dishes: [] });
    expect(await updateMeal(db, m.id, { ...input, guests: "0" })).toMatchObject({ ok: false, errors: { guests: ERRORS.guests } });
    expect(await updateMeal(db, "nope", input)).toEqual({ ok: false, notFound: true });
    expect(await updateMeal(db, m.id, { ...input, name: "חג", guests: "5" })).toEqual({ ok: true });
    expect(await getMeal(db, m.id)).toMatchObject({ name: "חג", guests: 5 });
    await deleteMeal(db, m.id);
    expect(await getMeal(db, m.id)).toBeUndefined();
  });
});

describe("dishes and the shopping list", () => {
  it("buy ingredients go on the list under the meal group; pantry ones do not", async () => {
    const db = getDb();
    await pantry("שמן זית");
    const m = await newMeal();
    expect(await addDish(db, m.id, "  סלט ", "עגבניות, שמן זית\nבצל")).toEqual({ ok: true });
    expect(await getMeal(db, m.id)).toMatchObject({ dishes: [{ name: "סלט", ingredients: ["עגבניות", "שמן זית", "בצל"] }] });
    expect((await oneOffs()).map((o) => [o.name, o.group, o.mealId]).sort()).toEqual([
      ["בצל", "ארוחה: ארוחת שישי", m.id],
      ["עגבניות", "ארוחה: ארוחת שישי", m.id],
    ]);
    expect((await loadMealPage(db, m.id))!.onList).toBe(2);
    const [section] = await loadSections(db);
    // No meal block: each line is in its aisle group and says which meal it is for (#365).
    expect(section.groups).toMatchObject([
      { title: "פירות וירקות", lines: [{ name: "בצל", note: "לארוחת שישי" }, { name: "עגבניות", note: "לארוחת שישי" }] },
    ]);
  });

  it("rejects bad dishes", async () => {
    const db = getDb();
    const m = await newMeal();
    expect(await addDish(db, m.id, " ", "בצל")).toEqual({ ok: false, error: ERRORS.dish });
    expect(await addDish(db, m.id, "א".repeat(81), "")).toEqual({ ok: false, error: ERRORS.dish });
    const many = Array.from({ length: MAX_INGREDIENTS + 1 }, (_, i) => `מרכיב ${i}`).join(",");
    expect(await addDish(db, m.id, "מנה", many)).toEqual({ ok: false, error: ERRORS.ingredients });
    for (let i = 0; i < MAX_DISHES; i++) await addDish(db, m.id, `מנה ${i}`, "");
    expect(await addDish(db, m.id, "עוד", "")).toEqual({ ok: false, error: ERRORS.dishes });
  });

  it("the same ingredient in two dishes is listed once; removing one dish keeps it, removing both clears it", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    await addDish(db, m.id, "ב", "בצל, שום");
    expect(await oneOffs()).toHaveLength(2);
    const [a] = (await getMeal(db, m.id))!.dishes;
    await removeDish(db, m.id, a.id);
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["בצל", "שום"]);
    const [b] = (await getMeal(db, m.id))!.dishes;
    await removeDish(db, m.id, b.id);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("a tap flips יש and לקנות and the list follows", async () => {
    const db = getDb();
    await pantry("מלח");
    const m = await newMeal();
    await addDish(db, m.id, "א", "מלח, בצל");
    expect((await oneOffs()).map((o) => o.name)).toEqual(["בצל"]);
    await toggleIngredient(db, m.id, "מלח");
    expect((await oneOffs()).map((o) => o.name)).toEqual(["בצל"]);
    await confirmMealList(db, m.id);
    expect((await oneOffs()).map((o) => o.name).sort()).toEqual(["בצל", "מלח"]);
    await toggleIngredient(db, m.id, "בצל");
    expect((await oneOffs()).map((o) => o.name)).toEqual(["מלח"]);
    await toggleIngredient(db, m.id, "מלח");
    expect(await oneOffs()).toHaveLength(0);
    await toggleIngredient(db, m.id, "unknown");
    await toggleIngredient(db, "nope", "מלח");
    expect(await oneOffs()).toHaveLength(0);
  });

  it("syncing again changes nothing; renaming the meal renames the group; ticks stay", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const [before] = await oneOffs();
    await db.repo<OneOff>(ONE_OFFS).update(before.id, { checked: true });
    await syncShopping(db, m.id);
    expect(await oneOffs()).toEqual([{ ...before, checked: true }]);
    await updateMeal(db, m.id, { ...input, name: "חג" });
    expect(await oneOffs()).toMatchObject([{ id: before.id, group: "ארוחה: חג", checked: true }]);
  });

  it("a typed line with the same name becomes the meal's line, not a second one", async () => {
    const db = getDb();
    const typed = await db.repo<OneOff>(ONE_OFFS).create({ name: " בצל ", checked: true, addedBy: "", createdAt: "x" });
    const other = await db.repo<OneOff>(ONE_OFFS).create({ name: "חסה", checked: false, addedBy: "", createdAt: "x" });
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const list = await oneOffs();
    expect(list).toHaveLength(2);
    expect(list.find((o) => o.id === typed.id)).toMatchObject({ name: "בצל", mealId: m.id, group: `ארוחה: ${m.name}`, checked: true });
    expect(list.find((o) => o.id === other.id)?.mealId).toBeUndefined();
    await syncShopping(db, m.id);
    expect(await oneOffs()).toHaveLength(2);
  });

  it("a line with an old spelling gets the current one", async () => {
    const db = getDb();
    const m = await newMeal();
    await addDish(db, m.id, "א", "בצל");
    const [one] = await oneOffs();
    await db.repo<OneOff>(ONE_OFFS).update(one.id, { name: "old" });
    await syncShopping(db, m.id);
    expect(await oneOffs()).toMatchObject([{ id: one.id, name: "בצל" }]);
  });

  it("a line without a key is removed", async () => {
    const db = getDb();
    const m = await newMeal();
    await db.repo<OneOff>(ONE_OFFS).create({ name: "x", checked: false, addedBy: "", createdAt: "x", mealId: m.id });
    await syncShopping(db, m.id);
    expect(await oneOffs()).toHaveLength(0);
  });

  it("deleting the meal takes its lines off the list, and leaves other lines", async () => {
    const db = getDb();
    const m = await newMeal();
    const other = await newMeal({ name: "אחרת" });
    await addDish(db, m.id, "א", "בצל");
    await addDish(db, other.id, "א", "שום");
    await deleteMeal(db, m.id);
    expect((await oneOffs()).map((o) => o.name)).toEqual(["שום"]);
  });

  it("copying scales the amounts from the source guests to this meal's guests", async () => {
    const db = getDb();
    const big = await newMeal({ name: "גדולה", guests: "8" });
    const small = await newMeal({ name: "קטנה", guests: "4" });
    await addDish(db, big.id, "עוגה", "8 ביצים, שוקולד מריר 200 גרם, בצל");
    await copyDishes(db, small.id, big.id);
    expect((await getMeal(db, small.id))!.dishes[0].ingredients).toEqual(["4 ביצים", "100 גרם שוקולד מריר", "בצל"]);
  });

  it("copies dishes from another meal", async () => {
    const db = getDb();
    const past = await newMeal({ name: "קודמת", date: "01/11/2026" });
    const now = await newMeal();
    await addDish(db, past.id, "סלט", "בצל, שום");
    expect(await copyDishes(db, now.id, past.id)).toBe(1);
    expect(await oneOffs()).toHaveLength(0);
    await confirmMealList(db, now.id);
    const copy = (await getMeal(db, now.id))!.dishes;
    expect(copy).toMatchObject([{ name: "סלט", ingredients: ["בצל", "שום"] }]);
    expect(copy[0].id).not.toBe((await getMeal(db, past.id))!.dishes[0].id);
    expect((await oneOffs()).filter((o) => o.mealId === now.id)).toHaveLength(2);
    expect(await copyDishes(db, now.id, past.id)).toBe(0);
    expect((await getMeal(db, now.id))!.dishes).toHaveLength(1);
    await addDish(db, past.id, "  חביתה ", "");
    expect(await copyDishes(db, now.id, past.id)).toBe(1);
    expect(await copyDishes(db, now.id, now.id)).toBe(0);
    expect(await copyDishes(db, now.id, "nope")).toBe(0);
  });

  it("copy stops at the dish limit", async () => {
    const db = getDb();
    const past = await newMeal({ name: "קודמת" });
    const now = await newMeal();
    for (let i = 0; i < MAX_DISHES; i++) await addDish(db, past.id, `מנה ${i}`, "");
    await addDish(db, now.id, "אחת", "");
    expect(await copyDishes(db, now.id, past.id)).toBe(MAX_DISHES - 1);
    expect(await copyDishes(db, now.id, past.id)).toBe(0);
  });
});

describe("pages", () => {
  it("list: upcoming and past rows with chips", async () => {
    const db = getDb();
    await pantry("בצל");
    const soon = await newMeal({ date: "11/12/2026" });
    await addDish(db, soon.id, "א", "בצל");
    const later = await newMeal({ name: "אחרי", date: "18/12/2026" });
    await addDish(db, later.id, "א", "בצל, שום");
    await newMeal({ name: "ישנה", date: "01/11/2026" });
    const r = await loadMealList(db, new Date("2026-12-04T10:00:00Z"));
    expect(r.upcoming).toEqual([
      { id: soon.id, name: "ארוחת שישי", line: "יום ו׳ 11/12 · 20:00 · 8 אנשים", chip: "הכול מוכן", ready: true, cost: "" },
      { id: later.id, name: "אחרי", line: "יום ו׳ 18/12 · 20:00 · 8 אנשים", chip: "1 לקנות", ready: false, cost: "" },
    ]);
    expect(r.past).toMatchObject([{ name: "ישנה", chip: "", ready: false }]);
  });

  it("list: a meal with no dishes has no tag", async () => {
    const m = await newMeal({ name: "ריקה", date: "18/12/2026" });
    const r = await loadMealList(getDb(), new Date("2026-12-04T10:00:00Z"));
    expect(r.upcoming.find((x) => x.id === m.id)).toMatchObject({ chip: "", ready: false });
  });

  it("past meal with missing ingredients has no chip", async () => {
    const db = getDb();
    const m = await newMeal({ name: "אתמול", date: "03/12/2026" });
    await addDish(db, m.id, "סלט", "בצל\nשום");
    const r = await loadMealList(db, new Date("2026-12-04T10:00:00Z"));
    expect(r.past).toMatchObject([{ name: "אתמול", chip: "", ready: false }]);
  });

  it("list works with defaults for now", async () => {
    expect(await loadMealList(getDb())).toEqual({ upcoming: [], past: [] });
  });

  it("meal page", async () => {
    const db = getDb();
    expect(await loadMealPage(db, "nope")).toBeUndefined();
    const past = await newMeal({ name: "קודמת", date: "01/11/2026" });
    await newMeal({ name: "ריקה" });
    await addDish(db, past.id, "סלט", "בצל");
    const older = await newMeal({ name: "ישנה", date: "01/10/2026" });
    await addDish(db, older.id, "מרק", "גזר");
    const m = await newMeal();
    await addDish(db, m.id, "מרק", "שום");
    const page = (await loadMealPage(db, m.id))!;
    expect(page.line).toBe("יום ו׳ 11/12 · 20:00 · 8 אנשים");
    expect(page.rows).toMatchObject([{ name: "שום", status: "buy" }]);
    expect(page.onList).toBe(1);
    expect(page.copyFrom).toEqual([
      { id: past.id, label: "קודמת · 01/11/2026" },
      { id: older.id, label: "ישנה · 01/10/2026" },
    ]);
  });
});

describe("loadHomeMeal", () => {
  const now = new Date("2026-12-04T10:00:00Z");

  it("is empty with no meal in the next 7 days", async () => {
    expect(await loadHomeMeal(getDb(), now)).toBeUndefined();
    await newMeal({ name: "רחוקה", date: "15/12/2026" });
    await newMeal({ name: "עברה", date: "01/12/2026" });
    expect(await loadHomeMeal(getDb(), now)).toBeUndefined();
  });

  it("shows the next meal with its day and what is left to buy", async () => {
    const db = getDb();
    await newMeal({ name: "אחרי", date: "10/12/2026" });
    const m = await newMeal({ date: "05/12/2026" });
    await addDish(db, m.id, "מרק", "שום, בצל");
    expect(await loadHomeMeal(db, now)).toEqual({ text: "ארוחת שישי · מחר · 2 לקנות", href: `/meals/${m.id}` });
  });

  it("works with the default clock", async () => {
    expect(await loadHomeMeal(getDb())).toBeUndefined();
  });
});
