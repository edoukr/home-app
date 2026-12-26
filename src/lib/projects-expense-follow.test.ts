import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addProject, addProjectItem, buyProjectItem, listProjectItems, retickItemsOfExpense, syncItemsToExpense, untickItemsOfExpense } from "./projects";
import { deleteExpense, getExpense, updateExpense, type Expense } from "./expenses";

describe("an expense changed in משרד reaches its project item (#1497)", () => {
  beforeEach(() => {
    process.env.DATA_BACKEND = "memory";
    resetDb();
  });

  async function setup() {
    const db = getDb();
    const p = await addProject(db, { name: "סלון", status: "בעבודה" });
    if (!p.ok) throw new Error("project");
    const i = await addProjectItem(db, p.project.id, "buy", { text: "צבע", price: "320" });
    if (!i.ok) throw new Error("item");
    const other = await addProjectItem(db, p.project.id, "buy", { text: "מברשת", price: "20" });
    if (!other.ok) throw new Error("item");
    await buyProjectItem(db, p.project.id, i.item.id, "300", "a@x.com");
    const find = async (id: string) => (await listProjectItems(db, p.project.id)).find((x) => x.id === id)!;
    const item = () => find(i.item.id);
    const expenseId = (await item()).expenseId!;
    return { db, item, expenseId, other: () => find(other.item.id) };
  }

  it("an edited amount becomes the item's price", async () => {
    const { db, item, expenseId } = await setup();
    const date = (await getExpense(db, expenseId))!.date;
    const res = await updateExpense(db, expenseId, { amount: "280", category: "בית", note: "פרויקט: סלון · צבע", date });
    if (!res.ok) throw new Error("save");
    await syncItemsToExpense(db, res.expense);
    expect(await item()).toMatchObject({ price: 28000, done: true });
    await syncItemsToExpense(db, res.expense);
    expect((await item()).price).toBe(28000);
  });

  it("an expense with no linked item changes nothing", async () => {
    const { db, item, other } = await setup();
    await syncItemsToExpense(db, { id: "nope", amount: 1 });
    await untickItemsOfExpense(db, "nope");
    await retickItemsOfExpense(db, "nope");
    expect((await item()).price).toBe(30000);
    expect((await other()).done).toBe(false);
  });

  it("a deleted expense unticks the item; the undo ticks it again", async () => {
    const { db, item, expenseId } = await setup();
    const gone = (await deleteExpense(db, expenseId)) as Expense;
    await untickItemsOfExpense(db, expenseId);
    expect((await item()).done).toBe(false);
    await untickItemsOfExpense(db, expenseId);
    await retickItemsOfExpense(db, expenseId);
    expect((await item()).done).toBe(false);
    await db.repo<Expense>("expenses").set(expenseId, { ...gone, amount: 31000 });
    await retickItemsOfExpense(db, expenseId);
    expect(await item()).toMatchObject({ done: true, price: 31000 });
    await retickItemsOfExpense(db, expenseId);
    expect((await item()).done).toBe(true);
  });
});
