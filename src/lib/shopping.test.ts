import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { ERRORS as EXPENSE_ERRORS, type Expense } from "@/lib/expenses";
import { addItem, getItem, type Item } from "@/lib/inventory";
import { addProject, addProjectItem, deleteProject, listProjectItems, setItemDone } from "@/lib/projects";
import { addStore } from "@/lib/stores";
import {
  backToStockText,
  buildSections,
  checkedCount,
  countText,
  ERRORS,
  expenseNote,
  MAX_TRIP_NOTE,
  finishShopping,
  finishSummary,
  splitExpense,
  allocateToProjects,
  forMealText,
  pantryLineQty,
  goneLineText,
  loadSuggestionNames,
  mealsText,
  recordBought,
  suggestNames,
  oneOffIds,
  lineCount,
  lineLabel,
  saveBoughtToPantry,
  takeOverOneOff,
  showStoreHeadings,
  lineSub,
  loadSections,
  addStatusText,
  addToShopping,
  ONE_OFFS,
  type OneOff,
  qtyText,
  sectionLines,
  setLineChecked,
  shoppingText,
  toggleLine,
  undoFinish,
  UNDO,
  type UndoRecord,
  type Line,
  type Section,
  type ShoppingProject,
  linesCategory,
} from "./shopping";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const record = async (db: ReturnType<typeof getDb>, id: string) => (await db.repo<UndoRecord>(UNDO).get(id))!;
const item = (id: string, o: Partial<Item> = {}): Item => ({
  id, name: id, place: "מקרר", category: "מוצרי חלב וביצים", amount: 0, unit: "יח׳", want: 1, min: o.min ?? o.want ?? 1, offList: false, counted: true, state: "have",
  needNow: false, hiddenUntil: null, store: "", storeId: "", price: null, note: "", checked: false, addedBy: "",
  createdAt: "2026-12-04T08:00:00.000Z", ...o,
});
const pitem = (id: string, o: Partial<ShoppingProject> = {}): ShoppingProject => ({
  id, projectId: "p", kind: "buy", text: id, price: null, storeId: "", done: false, checked: false, createdAt: "x", projectName: "מטבח", ...o,
});
const store = (id: string, name: string, o = {}) => ({
  id, name, kind: "חנות" as const, website: "", note: "", categories: [], isProjectDefault: false, senders: [], createdAt: "x", ...o,
});
const line = (key: string, o: Partial<Line> = {}): Line => ({ key, name: key, qty: "", note: "", addedBy: "", checked: false, ...o });

describe("linesCategory (#728)", () => {
  it.each([
    [["o:1", "o:2"], "מכולת"],
    [["i:1"], "מכולת"],
    [["o:1", "p:1"], "מכולת"],
    [["p:1", "i:1"], "מכולת"],
    [["p:1"], "בית"],
    [["p:1", "p:2"], "בית"],
    [[], "מכולת"],
  ])("%j -> %s", (keys, cat) => {
    expect(linesCategory(keys.map((key) => ({ key })))).toBe(cat);
  });
});

describe("texts", () => {
  it("qtyText follows the unit", () => {
    expect(qtyText(item("a"))).toBe("");
    expect(qtyText(item("a", { unit: "ק״ג", amount: 0, want: 1 }))).toBe("1 ק״ג");
    expect(qtyText(item("a", { amount: 1, want: 4 }))).toBe("×3");
    expect(qtyText(item("a", { want: 1.5 }))).toBe("×1.5");
    expect(qtyText(item("a", { unit: "ק״ג", amount: 0.5, want: 2 }))).toBe("1.5 ק״ג");
    expect(qtyText(item("a", { unit: "גרם", amount: 500, want: 100 }))).toBe("100 גרם");
    expect(qtyText(item("a", { counted: false, state: "out", want: 3 }))).toBe("");
  });
  it("lineSub and lineLabel", () => {
    expect(lineSub({ note: "", addedBy: "" })).toBe("");
    expect(lineSub({ note: "3%", addedBy: "" })).toBe("3%");
    expect(lineSub({ note: "3%", addedBy: "דנה" })).toBe("3% · הוסיף: דנה");
    expect(lineSub({ note: "", addedBy: "דנה" })).toBe("הוסיף: דנה");
    expect(lineLabel({ name: "חלב", qty: "×2" })).toBe("חלב ×2");
    expect(lineLabel({ name: "חלב", qty: "" })).toBe("חלב");
  });
  it("counts", () => {
    expect(countText(1)).toBe("פריט אחד");
    expect(countText(3)).toBe("3 פריטים");
    expect(backToStockText(1)).toBe("פריט אחד חוזר למלאי");
    expect(backToStockText(2)).toBe("2 פריטים חוזרים למלאי");
  });

  it.each([
    ["שופרסל", ["לחם"], "שופרסל: לחם"],
    ["שופרסל", ["לחם", "קוטג׳", "אורז"], "שופרסל: לחם, קוטג׳, אורז"],
    ["שופרסל", ["לחם", "קוטג׳", "אורז", "חלב", "ביצים"], "שופרסל: לחם, קוטג׳, אורז ועוד 2"],
    ["", ["לחם", "קוטג׳", "אורז"], "קניות: לחם, קוטג׳, אורז"],
    ["", ["לחם", "  ", "קוטג׳"], "קניות: לחם, קוטג׳"],
    ["הירקן של אבי", ["מלפפונים", "עגבניות"], "הירקן של אבי: מלפפונים, עגבניות"],
    ["שופרסל", [], "שופרסל"],
    ["", [], "קניות"],
  ])("expenseNote(%j, %j)", (store, names, expected) => {
    expect(expenseNote(store, names)).toBe(expected);
  });

  it("expenseNote stays within 120 characters", () => {
    const long = "ש".repeat(60);
    const note = expenseNote("חנות", [long, long, long, "x"]);
    expect(note).toHaveLength(MAX_TRIP_NOTE);
    expect(note.endsWith("…")).toBe(true);
  });
});

describe("finish summary and headings", () => {
  const sec = (groups: Section["groups"], storeId = ""): Section => ({ storeId, title: "בלי חנות", groups });
  const grp = (title: string, lines: Line[], project = false) => ({ title, project, lines });

  it("counts only pantry items as returning to stock; project items name their project (#324)", () => {
    const s = sec([
      grp("חלב", [line("i:1", { checked: true }), line("i:2", { checked: true }), line("i:3")]),
      grp("פרויקט: צביעת חדר שינה", [line("p:1", { checked: true })], true),
      grp("פרויקט: מטבח", [line("p:2", { checked: true }), line("p:3", { checked: true })], true),
      grp("עוד דברים", [line("o:1", { checked: true }), line("o:2", { checked: true })]),
    ]);
    expect(finishSummary(s)).toEqual(["2 פריטים חוזרים למלאי", "פריט אחד לפרויקט צביעת חדר שינה", "2 פריטים לפרויקט מטבח", "2 פריטים נקנים"]);
    expect(finishSummary(sec([grp("עוד דברים", [line("o:1", { checked: true })])]))).toEqual(["פריט אחד נקנה"]);
    expect(finishSummary(sec([grp("פרויקט: מטבח", [line("p:1", { checked: true })], true)]))).toEqual(["פריט אחד לפרויקט מטבח"]);
  });

  it("store headings show only when a store is set up (#252)", () => {
    expect(showStoreHeadings([sec([])])).toBe(false);
    expect(showStoreHeadings([sec([]), { ...sec([]), storeId: "a" }])).toBe(true);
    expect(showStoreHeadings([])).toBe(false);
    expect(lineCount([sec([grp("x", [line("i:1"), line("i:2")]), grp("y", [line("o:1")])])])).toBe(3);
  });

  it("forMealText", () => {
    expect(forMealText(["ארוחת שישי"])).toBe("לארוחת שישי");
    expect(forMealText(["ארוחת שישי", "ארוחת שבת", "ארוחת שישי"])).toBe("לארוחת שישי, לארוחת שבת");
    expect(forMealText(["חג"])).toBe("לארוחה: חג");
    expect(forMealText([])).toBe("");
  });

  it("a pantry line keeps its note and adds the meals (#365)", () => {
    const sections = buildSections([item("חלב", { note: "3%" }), item("ביצים")], [], [], [], new Map([["חלב", ["ארוחת שישי"]], ["ביצים", ["ארוחת שבת"]]]));
    expect(sectionLines(sections[0]).map((l) => [l.name, l.note])).toEqual([["ביצים", "לארוחת שבת"], ["חלב", "3% · לארוחת שישי"]]);
  });

  it("a meal line with an unknown name goes to עוד דברים, a meal line with a store section does not repeat", () => {
    const meal: OneOff = { id: "m", name: "זעפרן מיוחד", checked: false, addedBy: "", createdAt: "x", mealId: "x", mealKey: "k", group: "ארוחה: ארוחת שישי" };
    const sections = buildSections([item("חלב", { storeId: "a" })], [], [store("a", "שופרסל")], [meal]);
    expect(sections.map((s) => [s.storeId, s.groups.map((g) => g.title)])).toEqual([["a", ["מוצרי חלב וביצים"]], ["", ["עוד דברים"]]]);
    expect(sections[1].groups[0].lines[0]).toMatchObject({ name: "זעפרן מיוחד", note: "לארוחת שישי" });
  });
});

describe("meal lines take a store (#768)", () => {
  const meal = (name: string): OneOff => ({ id: name, name, checked: false, addedBy: "", createdAt: "x", mealId: "m", mealKey: name, group: "ארוחה: שישי" });
  const stores = [store("a", "שופרסל", { categories: ["מוצרי חלב וביצים"] }), store("b", "ירקן", { categories: ["פירות וירקות"] })];
  const where = (sections: ReturnType<typeof buildSections>, name: string) =>
    sections.find((s) => s.groups.some((g) => g.lines.some((l) => l.name === name)))?.storeId;

  it.each([
    ["ביצים", "a"],
    ["  ביצים ", "a"],
    ["עגבניות", "b"],
    ["זעפרן מיוחד", ""],
  ])("%s goes to store %j by its category", (name, storeId) => {
    expect(where(buildSections([], [], stores, [meal(name)]), name)).toBe(storeId);
  });

  it("follows the pantry item's own store over the category default", () => {
    const sections = buildSections([item("ביצים", { amount: 5, storeId: "b" })], [], stores, [meal("ביצים")]);
    expect(where(sections, "ביצים")).toBe("b");
  });

  it("a pantry item with no store keeps its meal line under בלי חנות", () => {
    const sections = buildSections([item("זעפרן", { category: "אחר" })], [], stores, [meal("זעפרן")]);
    expect(where(sections, "זעפרן")).toBe("");
  });
});

describe("after shopping: save to pantry (#365)", () => {
  it("finishing reports the bought one-offs that are not in the pantry; saveBoughtToPantry adds them", async () => {
    const db = getDb();
    await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "1", want: "1" });
    await addToShopping(db, "מלפפון", "דנה");
    await addToShopping(db, "נורות לד", "דנה");
    for (const l of sectionLines((await loadSections(db))[0])) await setLineChecked(db, l.key, true);
    const r = await finishShopping(db, { storeId: "", amount: "", paidBy: "a@x.com" });
    if (!r.ok) throw new Error(r.error);
    expect(r.bought.sort()).toEqual(["מלפפון", "נורות לד"]);
    expect(await saveBoughtToPantry(db, ["מלפפון", " נורות   לד ", "חלב", ""], "דנה")).toBe(2);
    expect(await saveBoughtToPantry(db, ["מלפפון"], "דנה")).toBe(0);
    expect(await saveBoughtToPantry(db, ["א".repeat(81)], "דנה")).toBe(0);
    const items = await (await import("@/lib/inventory")).listItems(db);
    expect(items.find((i) => i.name === "מלפפון")).toMatchObject({ category: "פירות וירקות", amount: 1, want: 1, place: "מקרר" });
    expect(items.find((i) => i.name === "נורות לד")).toMatchObject({ category: "אחר" });
  });
});

describe("buildSections", () => {
  const stores = [store("b", "ירקן", { categories: ["פירות וירקות"] }), store("a", "שופרסל", { isProjectDefault: true })];

  it("is empty when nothing is needed", () => {
    expect(buildSections([item("x", { amount: 1 })], [], stores)).toEqual([]);
  });

  it("groups by store, category order, then projects; stores by name, no store last", () => {
    const sections = buildSections(
      [
        item("חלב", { addedBy: "דנה", note: "3%", want: 2 }),
        item("תפוח", { category: "פירות וירקות" }),
        item("סבון", { category: "ניקיון", storeId: "a" }),
        item("אפרסק", { category: "פירות וירקות", checked: true }),
        item("בננה", { category: "פירות וירקות" }),
        item("מלא", { amount: 5 }),
      ],
      [pitem("צבע"), pitem("מברשת", { projectName: "ארון" }), pitem("בורג", { storeId: "b" }), pitem("קנוי", { done: true })],
      stores,
    );
    expect(sections.map((s) => [s.storeId, s.title])).toEqual([["b", "ירקן"], ["a", "שופרסל"], ["", "בלי חנות"]]);
    const [veg, shufersal, none] = sections;
    expect(veg.groups.map((g) => [g.title, g.project, g.lines.map((l) => l.name)])).toEqual([
      ["פירות וירקות", false, ["בננה", "תפוח", "אפרסק"]],
      ["פרויקט: מטבח", true, ["בורג"]],
    ]);
    expect(shufersal.groups.map((g) => [g.title, g.lines.map((l) => l.name)])).toEqual([
      ["ניקיון", ["סבון"]],
      ["פרויקט: ארון", ["מברשת"]],
      ["פרויקט: מטבח", ["צבע"]],
    ]);
    expect(none.groups).toEqual([
      { title: "מוצרי חלב וביצים", project: false, lines: [{ key: "i:חלב", name: "חלב", qty: "×2", note: "3%", addedBy: "דנה", checked: false }] },
    ]);
  });

  it("project items with no default store go to the no-store section", () => {
    const sections = buildSections([], [pitem("צבע")], [store("b", "ירקן")]);
    expect(sections).toEqual([
      { storeId: "", title: "בלי חנות", groups: [{ title: "פרויקט: מטבח", project: true, lines: [line("p:צבע", { name: "צבע" })] }] },
    ]);
  });
});

it("equal names keep a stable order", () => {
  const sections = buildSections([item("2", { name: "חלב" }), item("1", { name: "חלב" })], [], []);
  expect(sectionLines(sections[0]).map((l) => l.key)).toEqual(["i:1", "i:2"]);
});

describe("toggleLine, counts", () => {
  const section: Section = {
    storeId: "", title: "בלי חנות",
    groups: [{ title: "אחר", project: false, lines: [line("i:a", { name: "א" }), line("i:b", { name: "ב" })] }],
  };
  it("ticks a line and moves it to the bottom, and back", () => {
    const ticked = toggleLine([section], "i:a");
    expect(ticked[0].groups[0].lines.map((l) => [l.key, l.checked])).toEqual([["i:b", false], ["i:a", true]]);
    expect(checkedCount(ticked[0])).toBe(1);
    expect(sectionLines(ticked[0])).toHaveLength(2);
    const back = toggleLine(ticked, "i:a");
    expect(back[0].groups[0].lines.map((l) => l.key)).toEqual(["i:a", "i:b"]);
    expect(checkedCount(section)).toBe(0);
  });
  it("an unknown key changes nothing", () => {
    expect(toggleLine([section], "i:zzz")).toEqual([section]);
  });
});

describe("shoppingText", () => {
  it("lists what is left, by store and group", () => {
    const sections: Section[] = [
      { storeId: "a", title: "שופרסל", groups: [{ title: "חלב", project: false, lines: [line("1", { name: "חלב", qty: "×2", note: "3%" }), line("2", { name: "גבינה" }), line("3", { name: "ביצים", checked: true })] }] },
      { storeId: "b", title: "ירקן", groups: [{ title: "ירקות", project: false, lines: [line("4", { checked: true })] }] },
    ];
    expect(shoppingText(sections)).toBe("רשימת קניות\n\nשופרסל\nחלב\n- חלב ×2 (3%)\n- גבינה");
  });
  it("has no store header when there is only 'בלי חנות'", () => {
    const sections: Section[] = [{ storeId: "", title: "בלי חנות", groups: [{ title: "לחם ומאפים", project: false, lines: [line("1", { name: "לחם" })] }] }];
    expect(shoppingText(sections)).toBe("רשימת קניות\n\nלחם ומאפים\n- לחם");
  });
  it("is empty when nothing is left", () => {
    expect(shoppingText([])).toBe("");
  });
});

describe("storage", () => {
  async function setup() {
    const db = getDb();
    const shop = await addStore(db, { name: "שופרסל", kind: "חנות", categories: ["מוצרי חלב וביצים"], isProjectDefault: true });
    if (!shop.ok) throw new Error("store");
    const milk = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "0", want: "3" }, new Date(), "דנה");
    const flour = await addItem(db, { name: "קמח", place: "מזווה", category: "אפייה", amount: "1", want: "1", note: "" });
    const salt = await addItem(db, { name: "מלח", place: "מזווה", category: "תבלינים", unit: "גרם", counted: "no" });
    const proj = await addProject(db, { name: "מטבח", status: "בעבודה" });
    if (!milk.ok || !flour.ok || !salt.ok || !proj.ok) throw new Error("setup");
    await db.repo<Item>("inventory").update(flour.item.id, { needNow: true });
    await db.repo<Item>("inventory").update(salt.item.id, { state: "out" });
    const paint = await addProjectItem(db, proj.project.id, "buy", { text: "צבע" });
    if (!paint.ok) throw new Error("paint");
    return { db, shop: shop.store, milk: milk.item, flour: flour.item, salt: salt.item, project: proj.project, paint: paint.item };
  }

  it("loadSections reads items, project items and stores; deleted projects are skipped", async () => {
    const s = await setup();
    const sections = await loadSections(s.db);
    expect(sections.map((x) => x.title)).toEqual(["שופרסל", "בלי חנות"]);
    expect(sectionLines(sections[0]).map((l) => l.name)).toEqual(["חלב", "צבע"]);
    await s.db.repo("project-items").create({ projectId: "gone", kind: "buy", text: "יתום", price: null, done: false, createdAt: "x" });
    await deleteProject(s.db, s.project.id);
    expect(sectionLines((await loadSections(s.db))[0]).map((l) => l.name)).toEqual(["חלב"]);
  });

  it("setLineChecked says whether the line still exists; goneLineText names the reason", async () => {
    const s = await setup();
    expect(await setLineChecked(s.db, `i:${s.milk.id}`, true)).toBe(true);
    expect(await setLineChecked(s.db, `p:${s.paint.id}`, true)).toBe(true);
    expect(await setLineChecked(s.db, "i:nope", true)).toBe(false);
    expect(await setLineChecked(s.db, "p:nope", true)).toBe(false);
    expect(await setLineChecked(s.db, "o:nope,nope2", true)).toBe(false);
    expect(await setLineChecked(s.db, "x:1", true)).toBe(false);
    const one = await s.db.repo<OneOff>(ONE_OFFS).create({ name: "נרות", checked: false, addedBy: "", createdAt: "x" });
    expect(await setLineChecked(s.db, `o:nope,${one.id}`, true)).toBe(true);
    expect(goneLineText({ key: "i:1", name: "יין אדום" })).toBe("יין אדום נמחק מהמלאי בינתיים");
    expect(goneLineText({ key: "o:1", name: "נרות" })).toBe("נרות כבר לא ברשימה");
    expect(goneLineText({ key: "p:1", name: "צבע" })).toBe("צבע כבר לא ברשימה");
  });

  it("setLineChecked ticks items and project items; unknown keys do nothing", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    await setLineChecked(s.db, "x:1", true);
    await setLineChecked(s.db, "i:nope", true);
    expect((await getItem(s.db, s.milk.id))?.checked).toBe(true);
    expect((await listProjectItems(s.db, s.project.id))[0].checked).toBe(true);
    await setLineChecked(s.db, `i:${s.milk.id}`, false);
    expect((await getItem(s.db, s.milk.id))?.checked).toBe(false);
  });

  it("finish: restocks ticked items, buys project items, logs one expense, leaves the rest", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const now = new Date("2026-12-04T10:00:00Z");
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "87.50", paidBy: "a@x.com" }, now);
    if (!r.ok) throw new Error(r.error);
    expect(r.count).toBe(2);
    expect(await getItem(s.db, s.milk.id)).toMatchObject({ amount: 3, checked: false, needNow: false });
    expect((await listProjectItems(s.db, s.project.id))[0]).toMatchObject({ done: true, checked: false });
    // Not ticked: still there. Not in this store: untouched.
    expect((await getItem(s.db, s.flour.id))?.needNow).toBe(true);
    expect((await getItem(s.db, s.salt.id))?.state).toBe("out");
    const expenses = await s.db.repo<Expense>("expenses").list();
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({ amount: 8750, category: "מכולת", paidBy: "a@x.com", date: "2026-12-04", note: "שופרסל: חלב, צבע" });
    expect((await record(s.db, r.undoId)).expenseId).toBe(expenses[0].id);
  });

  it("finish: priced project items are split from the groceries, and undo removes both", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 3000 });
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "87.50", paidBy: "a@x.com" }, new Date("2026-12-04T10:00:00Z"));
    if (!r.ok) throw new Error(r.error);
    const rows = (await s.db.repo<Expense>("expenses").list()).map((e) => [e.amount, e.category, e.note]);
    expect(rows).toEqual([
      [3000, "בית", "שופרסל · קניות: פרויקט " + s.project.name],
      [5750, "מכולת", "שופרסל: חלב"],
    ]);
    expect(await undoFinish(s.db, r.undoId, "a@x.com", new Date("2026-12-04T10:01:00Z"))).toBe(true);
    expect(await s.db.repo("expenses").list()).toHaveLength(0);
  });

  it("finish: project prices equal to the sum make only the project expense; a smaller sum keeps one expense", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 3000 });
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    await finishShopping(s.db, { storeId: s.shop.id, amount: "30", paidBy: "a" });
    expect((await s.db.repo<Expense>("expenses").list()).map((e) => [e.amount, e.category])).toEqual([[3000, "בית"]]);
    await s.db.repo("project-items").update(s.paint.id, { done: false, checked: true });
    await s.db.repo("expenses").list().then((l) => Promise.all(l.map((e) => s.db.repo("expenses").delete(e.id))));
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await finishShopping(s.db, { storeId: s.shop.id, amount: "20", paidBy: "a" });
    expect(await s.db.repo<Expense>("expenses").list()).toMatchObject([{ amount: 2000, category: "מכולת", note: "שופרסל: חלב, צבע" }]);
  });

  it("finish: only project items, the paid sum is the project's and the item price becomes it; undo restores", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 8990 });
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "95", paidBy: "a@x.com" }, new Date("2026-12-04T10:00:00Z"));
    if (!r.ok) throw new Error(r.error);
    expect((await s.db.repo<Expense>("expenses").list()).map((e) => [e.amount, e.category, e.note])).toEqual([[9500, "בית", "שופרסל · קניות: פרויקט מטבח"]]);
    expect((await s.db.repo<{ id: string; price: number }>("project-items").get(s.paint.id))?.price).toBe(9500);
    expect(await undoFinish(s.db, r.undoId, "a@x.com", new Date("2026-12-04T10:01:00Z"))).toBe(true);
    expect((await s.db.repo<{ id: string; price: number }>("project-items").get(s.paint.id))?.price).toBe(8990);
    expect(await s.db.repo("expenses").list()).toHaveLength(0);
  });

  it("#1496: unticking a project item bought on a trip takes back its expense, or only its share", async () => {
    const s = await setup();
    const screws = await addProjectItem(s.db, s.project.id, "buy", { text: "ברגים" });
    if (!screws.ok) throw new Error("screws");
    const projectItems = s.db.repo<{ id: string; price?: number; tripExpenseId?: string; tripShare?: number; done: boolean }>("project-items");
    await projectItems.update(s.paint.id, { price: 3000 });
    await projectItems.update(screws.item.id, { price: 1000 });
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    await setLineChecked(s.db, `p:${screws.item.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "40", paidBy: "a" });
    if (!r.ok) throw new Error(r.error);
    const expenses = s.db.repo<Expense>("expenses");
    const [trip] = await expenses.list();
    expect(await projectItems.get(s.paint.id)).toMatchObject({ tripExpenseId: trip.id, tripShare: 3000 });
    // One of two lines: its share leaves, the other stays.
    await setItemDone(s.db, s.project.id, screws.item.id, false, "a");
    expect(await expenses.list()).toMatchObject([{ id: trip.id, amount: 3000 }]);
    expect(await projectItems.get(screws.item.id)).toMatchObject({ done: false, tripExpenseId: "" });
    // The last line: the whole expense goes. Unticking twice does nothing more.
    await setItemDone(s.db, s.project.id, s.paint.id, false, "a");
    expect(await expenses.list()).toHaveLength(0);
    await setItemDone(s.db, s.project.id, s.paint.id, false, "a");
    expect(await expenses.list()).toHaveLength(0);
  });

  it("#1496: an item with no price, or an expense already gone, leaves the books alone", async () => {
    const s = await setup();
    const projectItems = s.db.repo<{ id: string }>("project-items");
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await finishShopping(s.db, { storeId: s.shop.id, amount: "20", paidBy: "a" });
    expect(await projectItems.get(s.paint.id)).not.toHaveProperty("tripExpenseId");
    await setItemDone(s.db, s.project.id, s.paint.id, false, "a");
    expect(await s.db.repo("expenses").list()).toHaveLength(1);
    await projectItems.update(s.paint.id, { done: true, tripExpenseId: "gone", tripShare: 500 });
    await setItemDone(s.db, s.project.id, s.paint.id, false, "a");
    await projectItems.update(s.paint.id, { done: true, tripExpenseId: "gone", tripShare: 0 });
    await setItemDone(s.db, s.project.id, s.paint.id, false, "a");
    expect(await s.db.repo("expenses").list()).toHaveLength(1);
  });

  it("#1496: undoing the finish clears the link", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 3000 });
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "30", paidBy: "a" }, new Date("2026-12-04T10:00:00Z"));
    if (!r.ok) throw new Error(r.error);
    await undoFinish(s.db, r.undoId, "a", new Date("2026-12-04T10:01:00Z"));
    expect(await s.db.repo("project-items").get(s.paint.id)).toMatchObject({ done: false, checked: true, tripExpenseId: "" });
  });

  it("finish: only project items with no price get the paid sum; a price changed after the finish is kept on undo", async () => {
    const s = await setup();
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "12.50", paidBy: "a" }, new Date("2026-12-04T10:00:00Z"));
    if (!r.ok) throw new Error(r.error);
    expect((await s.db.repo<Expense>("expenses").list()).map((e) => e.amount)).toEqual([1250]);
    expect((await s.db.repo<{ id: string; price: number }>("project-items").get(s.paint.id))?.price).toBe(1250);
    await s.db.repo("project-items").update(s.paint.id, { price: 2000 });
    await undoFinish(s.db, r.undoId, "a", new Date("2026-12-04T10:01:00Z"));
    expect((await s.db.repo<{ id: string; price: number }>("project-items").get(s.paint.id))?.price).toBe(2000);
  });

  it("finish: paying the same as the plan leaves the price and logs no price undo", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 3000 });
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "30", paidBy: "a" });
    expect(r.ok && (await record(s.db, r.undoId)).projectPrices).toEqual([]);
  });

  it("finish: pantry and project items, sum equal to the project price: only the project expense", async () => {
    const s = await setup();
    await s.db.repo("project-items").update(s.paint.id, { price: 3000 });
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    await finishShopping(s.db, { storeId: s.shop.id, amount: "30", paidBy: "a" });
    expect((await s.db.repo<Expense>("expenses").list()).map((e) => e.amount)).toEqual([3000]);
  });

  it("allocateToProjects: by planned price, equal when unpriced, cents to the first, grouped by project", () => {
    expect(allocateToProjects(10000, [{ id: "a", project: "X", price: 1000 }, { id: "b", project: "Y", price: 3000 }], "")).toEqual({
      prices: [{ id: "a", agorot: 2500 }, { id: "b", agorot: 7500 }],
      parts: [
        { agorot: 2500, category: "בית", note: "קניות: פרויקט X" },
        { agorot: 7500, category: "בית", note: "קניות: פרויקט Y" },
      ],
    });
    expect(allocateToProjects(100, [{ id: "a", project: "X", price: null }, { id: "b", project: "X", price: null }, { id: "c", project: "X", price: null }], "ש").prices.map((p) => p.agorot)).toEqual([34, 33, 33]);
    expect(allocateToProjects(100, [{ id: "a", project: "X", price: 1 }, { id: "b", project: "X", price: 2 }], "ש").parts).toEqual([{ agorot: 100, category: "בית", note: "ש · קניות: פרויקט X" }]);
  });

  it("splitExpense: project and pantry items ticked and a larger sum, no store", () => {
    expect(splitExpense(5000, [{ project: "מטבח", price: 3000 }, { project: "מטבח", price: 500 }], [{ key: "p:1", name: "ברגים" }, { key: "p:2", name: "צבע" }, { key: "i:1", name: "חלב" }], "")).toEqual([
      { agorot: 3500, category: "בית", note: "קניות: פרויקט מטבח" },
      { agorot: 1500, category: "מכולת", note: "קניות: חלב" },
    ]);
    expect(splitExpense(100, [], [{ key: "p:1", name: "ברגים" }], "")).toBeNull();
  });

  it("finish: no sum, no expense; not counted items go back to יש; extra stock stays", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.salt.id}`, true);
    await setLineChecked(s.db, `i:${s.flour.id}`, true);
    await s.db.repo<Item>("inventory").update(s.flour.id, { amount: 5 });
    const r = await finishShopping(s.db, { storeId: "", amount: "  ", paidBy: "a@x.com" });
    expect(r.ok && (await record(s.db, r.undoId)).expenseId).toBe("");
    expect(r.ok && (await undoFinish(s.db, r.undoId, "a@x.com"))).toBe(true);
    expect(await getItem(s.db, s.salt.id)).toMatchObject({ state: "out", checked: true });
    await finishShopping(s.db, { storeId: "", amount: "", paidBy: "a" });
    expect(await getItem(s.db, s.salt.id)).toMatchObject({ state: "have", needNow: false, checked: false });
    expect(await getItem(s.db, s.flour.id)).toMatchObject({ amount: 5, needNow: false });
    expect(await s.db.repo("expenses").list()).toHaveLength(0);
  });

  it("finish: only project items -> category בית, no store name when there is no store", async () => {
    const db = getDb();
    const proj = await addProject(db, { name: "גינה", status: "בעבודה" });
    if (!proj.ok) throw new Error("p");
    const paint = await addProjectItem(db, proj.project.id, "buy", { text: "עציץ" });
    if (!paint.ok) throw new Error("i");
    await setLineChecked(db, `p:${paint.item.id}`, true);
    const r = await finishShopping(db, { storeId: "", amount: "20", paidBy: "a@x.com" });
    expect(r.ok).toBe(true);
    expect((await db.repo<Expense>("expenses").list())[0]).toMatchObject({ category: "בית", note: "קניות: פרויקט גינה" });
  });

  it("finish: errors change nothing", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    expect(await finishShopping(s.db, { storeId: s.shop.id, amount: "abc", paidBy: "a" })).toEqual({ ok: false, error: ERRORS.amount });
    expect(await finishShopping(s.db, { storeId: s.shop.id, amount: "0", paidBy: "a" })).toEqual({ ok: false, error: ERRORS.amount });
    for (const big of ["99999999", "1000000.01", "99999999999"]) {
      expect(await finishShopping(s.db, { storeId: s.shop.id, amount: big, paidBy: "a" })).toEqual({ ok: false, error: EXPENSE_ERRORS.amountTooBig });
    }
    expect((await getItem(s.db, s.milk.id))?.amount).toBe(0);
    expect(await finishShopping(s.db, { storeId: "", amount: "", paidBy: "a" })).toEqual({ ok: false, error: ERRORS.nothing });
    expect(await finishShopping(s.db, { storeId: "nope", amount: "", paidBy: "a" })).toEqual({ ok: false, error: ERRORS.nothing });
  });

  it("undo puts everything back", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "10", paidBy: "a" });
    if (!r.ok) throw new Error(r.error);
    expect(await undoFinish(s.db, r.undoId, "a")).toBe(true);
    expect(await getItem(s.db, s.milk.id)).toMatchObject({ amount: 0, checked: true });
    expect((await listProjectItems(s.db, s.project.id))[0]).toMatchObject({ done: false, checked: true });
    expect(await s.db.repo("expenses").list()).toHaveLength(0);
    // The record is used up.
    expect(await s.db.repo(UNDO).list()).toHaveLength(0);
    expect(await undoFinish(s.db, r.undoId, "a")).toBe(false);
  });

  it("undo leaves alone what changed after the finish", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await setLineChecked(s.db, `p:${s.paint.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "10", paidBy: "a" });
    if (!r.ok) throw new Error(r.error);
    // The other phone marks the milk as needed again and the paint line is ticked again.
    await s.db.repo<Item>("inventory").update(s.milk.id, { amount: 1, needNow: true });
    await s.db.repo("project-items").update(s.paint.id, { done: false, checked: true });
    expect(await undoFinish(s.db, r.undoId, "a")).toBe(true);
    expect(await getItem(s.db, s.milk.id)).toMatchObject({ amount: 1, needNow: true });
    // The expense of the finish is still removed.
    expect(await s.db.repo("expenses").list()).toHaveLength(0);
  });

  it("undo keeps an expense that was moved to another category, and survives a deleted one", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "10", paidBy: "a" });
    if (!r.ok) throw new Error(r.error);
    const [expense] = await s.db.repo<Expense>("expenses").list();
    await s.db.repo<Expense>("expenses").update(expense.id, { category: "בילויים" });
    expect(await undoFinish(s.db, r.undoId, "a")).toBe(true);
    expect(await s.db.repo("expenses").list()).toHaveLength(1);

    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    const r2 = await finishShopping(s.db, { storeId: s.shop.id, amount: "10", paidBy: "a" });
    if (!r2.ok) throw new Error(r2.error);
    for (const e of await s.db.repo<Expense>("expenses").list()) if (e.category !== "בילויים") await s.db.repo("expenses").delete(e.id);
    expect(await undoFinish(s.db, r2.undoId, "a")).toBe(true);
  });

  it("undo does nothing for an unknown id, another person, or a record that is too old", async () => {
    const s = await setup();
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    const now = new Date("2026-12-04T10:00:00Z");
    const r = await finishShopping(s.db, { storeId: s.shop.id, amount: "10", paidBy: "a" }, now);
    if (!r.ok) throw new Error(r.error);
    expect(await undoFinish(s.db, "nope", "a", now)).toBe(false);
    expect(await undoFinish(s.db, r.undoId, "b", now)).toBe(false);
    expect(await undoFinish(s.db, r.undoId, "a", new Date("2026-12-04T10:30:01Z"))).toBe(false);
    expect(await getItem(s.db, s.milk.id)).toMatchObject({ amount: 3 });
    expect(await s.db.repo("expenses").list()).toHaveLength(1);
    // Used up even though it was too late.
    expect(await undoFinish(s.db, r.undoId, "a", now)).toBe(false);
  });

  it("a finish clears undo records older than a day", async () => {
    const s = await setup();
    const repo = s.db.repo<UndoRecord>(UNDO);
    await repo.create({ expenseId: "", items: [], projectIds: [], oneOffs: [], createdAt: "2026-12-01T00:00:00.000Z", by: "a" });
    const fresh = await repo.create({ expenseId: "", items: [], projectIds: [], oneOffs: [], createdAt: "2026-12-04T09:00:00.000Z", by: "a" });
    await setLineChecked(s.db, `i:${s.milk.id}`, true);
    await finishShopping(s.db, { storeId: s.shop.id, amount: "", paidBy: "a" }, new Date("2026-12-04T10:00:00Z"));
    const ids = (await repo.list()).map((x) => x.id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain(fresh.id);
  });

  it("undo skips missing items and expenses that are not shopping", async () => {
    const s = await setup();
    const repo = s.db.repo<UndoRecord>(UNDO);
    const now = new Date();
    const values = { amount: 1, state: "have" as const, needNow: false, checked: false };
    const other = await s.db.repo<Expense>("expenses").create({ amount: 100, category: "אחר", note: "ארנונה", date: "2026-12-04", paidBy: "a", createdAt: "x" });
    const odd = await repo.create({
      expenseId: other.id, items: [{ id: "gone", before: values, after: values }], projectIds: ["gone"], oneOffs: [], createdAt: now.toISOString(), by: "a",
    });
    expect(await undoFinish(s.db, odd.id, "a", now)).toBe(true);
    expect(await s.db.repo("expenses").get(other.id)).toBeDefined();
    const missing = await repo.create({ expenseId: "missing", items: [], projectIds: [], oneOffs: [], createdAt: now.toISOString(), by: "a" });
    expect(await undoFinish(s.db, missing.id, "a", now)).toBe(true);
  });
});

describe("one-offs", () => {
  const oneOffs = () => getDb().repo<OneOff>(ONE_OFFS).list();

  it("a new name becomes a one-off line under בלי חנות, not a pantry item", async () => {
    const db = getDb();
    expect(await addToShopping(db, "  נורות   לד ", "דנה", new Date("2026-12-04T10:00:00Z"))).toEqual({ ok: true, kind: "oneoff", name: "נורות לד", already: false, store: "" });
    expect(await oneOffs()).toMatchObject([{ name: "נורות לד", checked: false, addedBy: "דנה", createdAt: "2026-12-04T10:00:00.000Z" }]);
    expect(await db.repo("inventory").list()).toHaveLength(0);
    const sections = await loadSections(db);
    expect(sections).toMatchObject([{ storeId: "", title: "בלי חנות", groups: [{ title: "עוד דברים", lines: [{ name: "נורות לד", addedBy: "דנה", qty: "" }] }] }]);
  });

  it("typing it again adds it once and unticks it", async () => {
    const db = getDb();
    await addToShopping(db, "מתנה", "");
    const [one] = await oneOffs();
    await setLineChecked(db, `o:${one.id}`, true);
    await addToShopping(db, "מתנה ", "");
    expect(await oneOffs()).toMatchObject([{ id: one.id, checked: false }]);
  });

  it("a pantry name puts that item on the list instead", async () => {
    const db = getDb();
    const milk = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3", want: "1" });
    if (!milk.ok) throw new Error("setup");
    expect(await addToShopping(db, " חלב ", "דנה")).toEqual({ ok: true, kind: "pantry", name: "חלב", already: false, store: "" });
    expect(await getItem(db, milk.item.id)).toMatchObject({ needNow: true, addedBy: "דנה", checked: false });
    expect(await oneOffs()).toHaveLength(0);
  });

  it("says when the name is already on the list, and changes nothing", async () => {
    const db = getDb();
    const first = await addToShopping(db, "מתנה", "דנה");
    if (!first.ok) throw new Error("setup");
    expect(first.already).toBe(false);
    expect(addStatusText(first)).toBe("נוסף: מתנה");
    const again = await addToShopping(db, "מתנה", "יוסי");
    expect(again).toEqual({ ok: true, kind: "oneoff", name: "מתנה", already: true, store: "" });
    if (!again.ok) throw new Error("setup");
    expect(addStatusText(again)).toBe("מתנה כבר ברשימה");
    expect(await oneOffs()).toHaveLength(1);

    const milk = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3", want: "1" });
    if (!milk.ok) throw new Error("setup");
    expect(await addToShopping(db, "חלב", "דנה")).toMatchObject({ already: false });
    expect(await addToShopping(db, "חלב", "יוסי")).toMatchObject({ kind: "pantry", already: true });
    expect(await getItem(db, milk.item.id)).toMatchObject({ addedBy: "דנה" });
    // Ticked: adding again puts it back as open.
    await setLineChecked(db, `i:${milk.item.id}`, true);
    expect(await addToShopping(db, "חלב", "דנה")).toMatchObject({ already: false });
  });

  it("says 'בלי חנות' only when the house has stores", async () => {
    const db = getDb();
    await db.repo("stores").create({ ...store("x", "שופרסל"), id: undefined } as never);
    const one = await addToShopping(db, "מתנה", "דנה");
    if (!one.ok) throw new Error("setup");
    expect(addStatusText(one)).toBe("נוסף: מתנה · בלי חנות");
    const milk = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3", want: "1" });
    if (!milk.ok) throw new Error("setup");
    expect(await addToShopping(db, "חלב", "דנה")).toMatchObject({ store: "בלי חנות" });
  });

  it("names the store of a pantry item", async () => {
    const db = getDb();
    const shufersal = await db.repo("stores").create({ ...store("x", "שופרסל"), id: undefined } as never);
    const milk = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3", want: "1" });
    if (!milk.ok) throw new Error("setup");
    await db.repo("inventory").update(milk.item.id, { storeId: (shufersal as { id: string }).id });
    expect(await addToShopping(db, "חלב", "דנה")).toMatchObject({ store: "שופרסל" });
  });

  it("rejects an empty or too long name", async () => {
    const db = getDb();
    expect(await addToShopping(db, "   ", "")).toEqual({ ok: false, error: ERRORS.name });
    expect(await addToShopping(db, "א".repeat(81), "")).toEqual({ ok: false, error: ERRORS.name });
    expect(await oneOffs()).toHaveLength(0);
  });

  it("ticking and finishing removes the one-off; undo brings it back; expense is groceries", async () => {
    const db = getDb();
    await addToShopping(db, "מתנה", "דנה", new Date("2026-12-04T10:00:00Z"));
    const [one] = await oneOffs();
    await setLineChecked(db, `o:${one.id}`, true);
    const r = await finishShopping(db, { storeId: "", amount: "50", paidBy: "a@x.com" });
    if (!r.ok) throw new Error(r.error);
    expect((await record(db, r.undoId)).oneOffs).toEqual([{ name: "מתנה", addedBy: "דנה", createdAt: "2026-12-04T10:00:00.000Z" }]);
    expect(await oneOffs()).toHaveLength(0);
    expect(await db.repo("inventory").list()).toHaveLength(0);
    expect(await db.repo<Expense>("expenses").list()).toMatchObject([{ category: "מכולת" }]);
    expect(await undoFinish(db, r.undoId, "a@x.com")).toBe(true);
    expect(await oneOffs()).toMatchObject([{ name: "מתנה", checked: true, addedBy: "דנה" }]);
  });

  it("a meal's lines get their own group, are not merged with typed ones, and keep the group on undo", async () => {
    const db = getDb();
    const repo = db.repo<OneOff>(ONE_OFFS);
    await repo.create({ name: "בצל", checked: false, addedBy: "", createdAt: "x", mealId: "m1", mealKey: "בצל", group: "ארוחה: שישי" });
    await repo.create({ name: "אבטיח", checked: false, addedBy: "", createdAt: "x", mealId: "m2", mealKey: "אבטיח", group: "ארוחה: אביב" });
    await addToShopping(db, "בצל", "דנה");
    const all = await oneOffs();
    expect(all).toHaveLength(3);
    const [section] = await loadSections(db);
    // Meal lines sit in their aisle group and name the meal; a typed one-off stays in "עוד דברים".
    expect(section.groups.map((g) => g.title)).toEqual(["פירות וירקות", "עוד דברים"]);
    expect(section.groups[0].lines.map((l) => [l.name, l.note])).toEqual([["אבטיח", "לארוחה: אביב"], ["בצל", "לארוחה: שישי"]]);
    expect(section.groups[1].lines.map((l) => [l.name, l.note])).toEqual([["בצל", ""]]);
    const meal = all.find((o) => o.mealId === "m1")!;
    await setLineChecked(db, `o:${meal.id}`, true);
    const r = await finishShopping(db, { storeId: "", amount: "", paidBy: "a@x.com" });
    if (!r.ok) throw new Error(r.error);
    expect((await record(db, r.undoId)).oneOffs).toEqual([{ name: "בצל", addedBy: "", createdAt: "x", mealId: "m1", mealKey: "בצל", group: "ארוחה: שישי" }]);
    await undoFinish(db, r.undoId, "a@x.com");
    expect((await oneOffs()).filter((o) => o.mealId === "m1")).toMatchObject([{ group: "ארוחה: שישי", checked: true }]);
  });

  it("the same ingredient from two meals is one line, ticked and finished together (#460)", async () => {
    const db = getDb();
    const repo = db.repo<OneOff>(ONE_OFFS);
    const a = await repo.create({ name: "ביצים", checked: false, addedBy: "", createdAt: "x", mealId: "m1", mealKey: "ביצים", group: "ארוחה: ארוחת שישי" });
    const b = await repo.create({ name: " ביצים ", checked: true, addedBy: "", createdAt: "x", mealId: "m2", mealKey: "ביצים", group: "ארוחה: ארוחת שבת" });
    const [section] = await loadSections(db);
    const lines = section.groups.flatMap((g) => g.lines);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ key: `o:${a.id},${b.id}`, note: "2 ארוחות", checked: false });
    expect(oneOffIds(lines[0].key)).toEqual([a.id, b.id]);
    // The pantry-tab count is the number of rows the user sees.
    expect(lineCount([section])).toBe(lines.length);
    expect(mealsText(2)).toBe("2 ארוחות");
    await setLineChecked(db, lines[0].key, true);
    const [after] = await loadSections(db);
    expect(after.groups.flatMap((g) => g.lines)[0].checked).toBe(true);
    const r = await finishShopping(db, { storeId: "", amount: "", paidBy: "a@x.com" });
    if (!r.ok) throw new Error(r.error);
    expect(r.count).toBe(1);
    expect(await repo.list()).toHaveLength(0);
  });

  it("suggests names while typing: start, then word, then inside (#265)", () => {
    const names = ["שמן חלב", "חלב", "חלבה", "  חלבה ", "אבקת חלב", "מילקי", "קמח"];
    expect(suggestNames("חל", names)).toEqual(["חלב", "חלבה", "אבקת חלב", "שמן חלב"]);
    expect(suggestNames("חלב", names)).toEqual(["חלבה", "אבקת חלב", "שמן חלב"]);
    expect(suggestNames("בקת", names)).toEqual(["אבקת חלב"]);
    expect(suggestNames("  ", names)).toEqual([]);
    expect(suggestNames("חל", names, 1)).toEqual(["חלב"]);
    expect(suggestNames("zzz", names)).toEqual([]);
  });

  it("suggestion names are pantry and recent names not on the list", async () => {
    const db = getDb();
    await addItem(db, { name: "חלב", category: "אחר", place: "מקרר", amount: "1", want: "1", counted: "yes" });
    await addItem(db, { name: "אורז", category: "אחר", place: "מקרר", amount: "1", want: "1", counted: "yes" });
    await recordBought(db, ["מטרייה"]);
    await addToShopping(db, "אורז", "דנה");
    const sections = await loadSections(db);
    expect((await loadSuggestionNames(db, sections)).sort()).toEqual(["חלב", "מטרייה"]);
  });
});

describe("one-off and pantry item with the same name (#553)", () => {
  it("undo after saving to the pantry keeps one thing: the item, back on the list ticked", async () => {
    const db = getDb();
    await addToShopping(db, "בננות", "דנה");
    for (const l of sectionLines((await loadSections(db))[0])) await setLineChecked(db, l.key, true);
    const r = await finishShopping(db, { storeId: "", amount: "", paidBy: "a" });
    if (!r.ok) throw new Error(r.error);
    await saveBoughtToPantry(db, r.bought, "דנה");
    expect(await undoFinish(db, r.undoId, "a")).toBe(true);
    expect(await db.repo<OneOff>(ONE_OFFS).list()).toHaveLength(0);
    const item = (await (await import("@/lib/inventory")).listItems(db)).find((i) => i.name === "בננות");
    expect(item).toMatchObject({ needNow: true, checked: true });
  });

  it("a new pantry item takes the place of a plain one-off with its name", async () => {
    const db = getDb();
    await addToShopping(db, "פטרוזיליה", "דנה");
    await db.repo<OneOff>(ONE_OFFS).create({ name: "מרק", checked: false, addedBy: "", createdAt: "x", mealId: "m1" });
    const added = await addItem(db, { name: "פטרוזיליה", place: "מקרר", category: "פירות וירקות", amount: "0", want: "1" });
    if (!added.ok) throw new Error("add");
    expect(await takeOverOneOff(db, " פטרוזיליה ", added.item.id, "דנה")).toBe(true);
    expect(await db.repo<OneOff>(ONE_OFFS).list()).toHaveLength(1);
    expect((await getItem(db, added.item.id))?.needNow).toBe(true);
    expect(await takeOverOneOff(db, "מרק", added.item.id, "דנה")).toBe(false);
    expect(await takeOverOneOff(db, "אין", added.item.id, "דנה")).toBe(false);
  });
});

describe("pantryLineQty (#1447)", () => {
  const need = (qty: number, unit: Item["unit"] = "יח׳") => ({ qty, unit });
  it.each([
    ["no meal need: the pantry amount", item("a", { amount: 0, want: 2 }), undefined, "×2"],
    ["uncounted item, meal needs 6", item("a", { counted: false, state: "out" }), need(6), "×6"],
    ["uncounted item, meal needs 1", item("a", { counted: false, state: "out" }), need(1), ""],
    ["uncounted item, meal needs kg", item("a", { counted: false, state: "out" }), need(1.3, "ק״ג"), "1.3 ק״ג"],
    ["meal needs more than the pantry buys", item("a", { amount: 0, want: 2 }), need(6), "×6"],
    ["pantry buys more than the meal needs", item("a", { amount: 0, want: 10 }), need(6), "×10"],
    ["same amount", item("a", { amount: 0, want: 6 }), need(6), "×6"],
    ["grams against a kg item", item("a", { amount: 0, want: 1, unit: "ק״ג" }), need(500, "גרם"), "1 ק״ג"],
    ["kg need against a gram item", item("a", { amount: 0, want: 500, unit: "גרם" }), need(2, "ק״ג"), "2 ק״ג"],
    ["units that do not match", item("a", { amount: 0, want: 2 }), need(1, "ליטר"), "×2"],
  ])("%s", (_n, i, n, expected) => {
    expect(pantryLineQty(i, n)).toBe(expected);
  });
  it("shows on the list line", () => {
    const sections = buildSections([item("עגבניות", { counted: false, state: "out" })], [], [], [], new Map([["עגבניות", ["ארוחת שישי"]]]), new Map([["עגבניות", need(6)]]));
    expect(sections[0].groups[0].lines[0]).toMatchObject({ qty: "×6", note: "לארוחת שישי" });
  });
});
