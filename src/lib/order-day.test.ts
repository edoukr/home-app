import { beforeEach, describe, expect, it } from "vitest";
import { getChore, loadChores, ORDER_ID, undoToday } from "@/lib/chores";
import { getDb, resetDb } from "@/lib/db";
import { ERRORS as EXPENSE_ERRORS, listMonthExpenses } from "@/lib/expenses";
import { addItem } from "@/lib/inventory";
import { amountLabel, emptyOrderErrors, loadOrder, orderText, saveOrder } from "@/lib/order-day";
import { addProject, addProjectItem } from "@/lib/projects";
import { addToShopping, ERRORS } from "@/lib/shopping";
import { addStore } from "@/lib/stores";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Monday 2026-11-30, 12:00 in Jerusalem.
const MONDAY = Date.parse("2026-11-30T10:00:00Z");

async function setup() {
  const db = getDb();
  await addStore(db, { name: "שופרסל", kind: "חנות", categories: ["מוצרי חלב וביצים"], senders: "@shufersal.co.il" });
  await addStore(db, { name: "מחסני השוק", kind: "חנות", categories: ["אפייה"] });
  await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "0", want: "2" });
  await addItem(db, { name: "גבינה", place: "מקרר", category: "מוצרי חלב וביצים", amount: "0", want: "1" });
  await addItem(db, { name: "קמח", place: "מזווה", category: "אפייה", amount: "0", want: "1" });
  await addItem(db, { name: "סבון", place: "אמבטיה", category: "אחר", amount: "0", want: "1" });
  await loadChores(db, MONDAY);
  return db;
}

const month = () => listMonthExpenses(getDb(), "2026-11");

describe("order card text", () => {
  it("says how many are ready", () => {
    expect(orderText(0)).toBe("הרשימה ריקה");
    expect(orderText(1)).toBe("מוצר אחד ברשימה");
    expect(orderText(5)).toBe("5 מוצרים ברשימה");
  });
});

describe("amountLabel", () => {
  it("is a question for one field, else the store; never 'בלי חנות'", () => {
    expect(amountLabel({ storeId: "", title: "בלי חנות" }, 1)).toBe("כמה שילמנו? (₪)");
    expect(amountLabel({ storeId: "s", title: "שופרסל" }, 1)).toBe("כמה שילמנו? (₪)");
    expect(amountLabel({ storeId: "s", title: "שופרסל" }, 2)).toBe("שופרסל (₪)");
    expect(amountLabel({ storeId: "", title: "בלי חנות" }, 2)).toBe("שאר הדברים (₪)");
  });
});

describe("loadOrder", () => {
  it("counts the whole list, per store, and knows which stores send mail", async () => {
    const db = await setup();
    const order = await loadOrder(db);
    expect(order.count).toBe(4);
    expect(order.text).toBe("4 מוצרים ברשימה");
    expect(order.stores).toEqual([
      { storeId: expect.any(String), title: "מחסני השוק", count: 1, mail: false },
      { storeId: expect.any(String), title: "שופרסל", count: 2, mail: true },
      { storeId: "", title: "בלי חנות", count: 1, mail: false },
    ]);
  });

  it("is empty with nothing low", async () => {
    expect(await loadOrder(getDb())).toEqual({ count: 0, text: "הרשימה ריקה", stores: [] });
  });
});

describe("saveOrder", () => {
  it("makes one expense per store with an amount, then marks the chore done", async () => {
    const db = await setup();
    const [market, shufersal, none] = (await loadOrder(db)).stores;
    const r = await saveOrder(db, ORDER_ID, "dana@x.com", { [market.storeId]: "120.50", [shufersal.storeId]: " ", [none.storeId]: "" }, MONDAY);
    expect(r).toEqual({ ok: true, expenses: 1 });
    const expenses = await month();
    expect(expenses).toHaveLength(1);
    expect(expenses[0]).toMatchObject({
      amount: 12050,
      category: "מכולת",
      paidBy: "dana@x.com",
      note: "מחסני השוק: קמח",
      date: "2026-11-30",
    });
    expect((await getChore(db, ORDER_ID))!.lastDoneAt).toBe(MONDAY);
  });

  it("uses the home category for project items, and no store name without a store", async () => {
    const db = getDb();
    await loadChores(db, MONDAY);
    const added = await addProject(db, { name: "מטבח", status: "בעבודה" });
    const projectId = (added as { project: { id: string } }).project.id;
    await addProjectItem(db, projectId, "buy", { text: "ברגים" });
    expect((await loadOrder(db)).stores).toHaveLength(1);
    expect(await saveOrder(db, ORDER_ID, "a@x.com", { "": "30" }, MONDAY)).toEqual({ ok: true, expenses: 1 });
    expect((await month())[0]).toMatchObject({ category: "בית", note: "קניות: ברגים" });
  });

  it("an order made only of one-off lines is groceries (#728)", async () => {
    const db = getDb();
    await loadChores(db, MONDAY);
    await addToShopping(db, "חלב", "");
    await addToShopping(db, "ביצים", "");
    expect(await saveOrder(db, ORDER_ID, "a@x.com", { "": "345.50" }, MONDAY)).toEqual({ ok: true, expenses: 1 });
    expect((await month())[0]).toMatchObject({ category: "מכולת", note: "קניות: ביצים, חלב" });
  });

  it("skipping saves no expense but marks it done", async () => {
    const db = await setup();
    expect(await saveOrder(db, ORDER_ID, "a@x.com", {}, MONDAY)).toEqual({ ok: true, expenses: 0 });
    expect(await month()).toHaveLength(0);
    expect((await getChore(db, ORDER_ID))!.lastDoneAt).toBe(MONDAY);
  });

  it("saves nothing when an amount is bad", async () => {
    const db = await setup();
    const { stores } = await loadOrder(db);
    const r = await saveOrder(db, ORDER_ID, "a@x.com", { [stores[0].storeId]: "50", [stores[1].storeId]: "abc", nope: "5" }, MONDAY);
    expect(r).toEqual({ ok: false, errors: { [stores[1].storeId]: expect.any(String) } });
    expect(await month()).toHaveLength(0);
    expect((await getChore(db, ORDER_ID))!.lastDoneAt).toBeNull();
  });

  it.each(["99999999", "1000000.01", "99999999999"])("says too big for %s, not the format message", async (big) => {
    const db = await setup();
    const { stores } = await loadOrder(db);
    const r = await saveOrder(db, ORDER_ID, "a@x.com", { [stores[0].storeId]: big, [stores[1].storeId]: "abc" }, MONDAY);
    expect(r).toEqual({ ok: false, errors: { [stores[0].storeId]: EXPENSE_ERRORS.amountTooBig, [stores[1].storeId]: ERRORS.amount } });
  });

  it("only works for the order chore", async () => {
    const db = await setup();
    expect(await saveOrder(db, "nope", "a@x.com", {}, MONDAY)).toEqual({ ok: false, notFound: true });
    expect(await saveOrder(db, "starter-0", "a@x.com", {}, MONDAY)).toEqual({ ok: false, notFound: true });
  });
});

describe("undo and order again", () => {
  it("undoing the order removes its expenses; ordering again makes one set, not two", async () => {
    const db = await setup();
    const [market] = (await loadOrder(db)).stores;
    await saveOrder(db, ORDER_ID, "dana@x.com", { [market.storeId]: "342.5" }, MONDAY);
    expect(await month()).toHaveLength(1);
    expect(await undoToday(db, ORDER_ID, MONDAY, "dana@x.com")).toBe(true);
    expect(await month()).toHaveLength(0);
    await saveOrder(db, ORDER_ID, "dana@x.com", { [market.storeId]: "342.5" }, MONDAY);
    expect(await month()).toHaveLength(1);
  });

  it("ordering twice in a row saves nothing the second time", async () => {
    const db = await setup();
    const [market] = (await loadOrder(db)).stores;
    await saveOrder(db, ORDER_ID, "dana@x.com", { [market.storeId]: "10" }, MONDAY);
    expect(await saveOrder(db, ORDER_ID, "edo@x.com", { [market.storeId]: "10" }, MONDAY)).toEqual({ ok: true, expenses: 0 });
    expect(await month()).toHaveLength(1);
  });
});

describe("emptyOrderErrors", () => {
  const plain = { storeId: "a", title: "א", count: 1, mail: false };
  const mail = { storeId: "b", title: "ב", count: 1, mail: true };
  const other = { ...plain, storeId: "c" };
  it.each([
    ["nothing typed", [plain], { a: "" }, true],
    ["spaces only", [plain], { a: "  " }, true],
    ["missing key", [plain, other], {}, true],
    ["an amount typed", [plain], { a: "12" }, false],
    ["one of two typed", [plain, other], { c: "5" }, false],
    ["a mail store may stay empty", [plain, mail], {}, false],
    ["no stores", [], {}, false],
  ])("%s", (_n, stores, amounts, bad) => {
    const r = emptyOrderErrors(stores, amounts);
    expect(Object.keys(r).length > 0).toBe(bad);
    if (bad) expect(r[stores[0].storeId]).toBe(ERRORS.amount);
  });
});
