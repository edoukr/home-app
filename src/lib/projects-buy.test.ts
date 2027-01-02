import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addProject, addProjectItem, buyProjectItem, ERRORS, listProjectItems, projectExpenseNote, setItemDone } from "./projects";

type Row = { id: string; amount: number; category: string; note: string; paidBy: string };

describe("buying a project item logs an expense (#912)", () => {
  beforeEach(() => {
    process.env.DATA_BACKEND = "memory";
    resetDb();
  });

  async function setup(price = "1890") {
    const db = getDb();
    const p = await addProject(db, { name: "אמבטיה", status: "בעבודה" });
    if (!p.ok) throw new Error("project");
    const i = await addProjectItem(db, p.project.id, "buy", { text: "אסלה", price });
    if (!i.ok) throw new Error("item");
    return { db, pid: p.project.id, id: i.item.id };
  }
  const expenses = (db: ReturnType<typeof getDb>) => db.repo<Row>("expenses").list();

  it.each([
    ["1750", 175000],
    ["1,750.50", 175050],
    ["1750.5", 175050],
    [" 40 ", 4000],
    ["12,5", 1250],
  ])("pays %s", async (typed, agorot) => {
    const { db, pid, id } = await setup();
    expect(await buyProjectItem(db, pid, id, typed, "a@x.com")).toEqual({ ok: true });
    const [e, ...rest] = await expenses(db);
    expect(rest).toHaveLength(0);
    expect(e).toMatchObject({ amount: agorot, category: "בית", note: "פרויקט: אמבטיה · אסלה", paidBy: "a@x.com" });
    expect((await listProjectItems(db, pid))[0]).toMatchObject({ done: true, price: agorot, expenseId: e.id });
  });

  it.each(["", "abc", "0", "-5", "1,2,3"])("refuses %j and changes nothing", async (typed) => {
    const { db, pid, id } = await setup();
    expect(await buyProjectItem(db, pid, id, typed)).toEqual({ ok: false, error: ERRORS.price });
    expect(await expenses(db)).toHaveLength(0);
    expect((await listProjectItems(db, pid))[0]).toMatchObject({ done: false, price: 189000 });
  });

  it("refuses a huge amount with its own message", async () => {
    const { db, pid, id } = await setup();
    expect(await buyProjectItem(db, pid, id, "99999999")).toEqual({ ok: false, error: ERRORS.priceTooBig });
  });

  it("ignores a wrong project, a task, a missing item and an item already bought", async () => {
    const { db, pid, id } = await setup();
    const task = await addProjectItem(db, pid, "task", { text: "לקדוח" });
    if (!task.ok) throw new Error("task");
    expect(await buyProjectItem(db, "nope", id, "5")).toEqual({ notFound: true });
    expect(await buyProjectItem(db, pid, task.item.id, "5")).toEqual({ notFound: true });
    expect(await buyProjectItem(db, pid, "nope", "5")).toEqual({ notFound: true });
    await buyProjectItem(db, pid, id, "5");
    expect(await expenses(db)).toHaveLength(1);
  });

  it("says so, with the amount, when the other phone already bought it (#1825)", async () => {
    const { db, pid, id } = await setup("350.50");
    await buyProjectItem(db, pid, id, "340");
    expect(await buyProjectItem(db, pid, id, "350.50")).toEqual({ ok: false, alreadyBought: true, error: "כבר סומן כנקנה בטלפון השני (₪340)" });
    expect(await expenses(db)).toHaveLength(1);
    expect((await listProjectItems(db, pid)).find((i) => i.id === id)?.price).toBe(34000);
  });

  it("omits the amount when the bought item has none", async () => {
    const { db, pid, id } = await setup();
    await setItemDone(db, pid, id, true);
    await db.repo<{ id: string; price: number | null }>("project-items").update(id, { price: null });
    expect(await buyProjectItem(db, pid, id, "5")).toEqual({ ok: false, alreadyBought: true, error: "כבר סומן כנקנה בטלפון השני" });
  });

  it("unticking removes the expense; a plain tick and untick log none", async () => {
    const { db, pid, id } = await setup();
    await buyProjectItem(db, pid, id, "1750");
    await setItemDone(db, pid, id, false);
    expect(await expenses(db)).toHaveLength(0);
    expect((await listProjectItems(db, pid))[0]).toMatchObject({ done: false, expenseId: "" });
    await setItemDone(db, pid, id, true);
    await setItemDone(db, pid, id, false);
    expect(await expenses(db)).toHaveLength(0);
  });

  it("unticking leaves an expense that was edited into something else, and copes with one that is gone", async () => {
    const { db, pid, id } = await setup();
    await buyProjectItem(db, pid, id, "1750");
    const [e] = await expenses(db);
    await db.repo("expenses").update(e.id, { category: "אחר" });
    await setItemDone(db, pid, id, false);
    expect(await expenses(db)).toHaveLength(1);
    await buyProjectItem(db, pid, id, "1750");
    const second = (await expenses(db)).find((x) => x.id !== e.id)!;
    await db.repo("expenses").delete(second.id);
    await setItemDone(db, pid, id, false);
    expect(await expenses(db)).toHaveLength(1);
  });

  it("builds the note", () => {
    expect(projectExpenseNote("א", "ב")).toBe("פרויקט: א · ב");
    // A long project name and item still fit an expense note.
    expect(projectExpenseNote("א".repeat(80), "ב".repeat(200))).toHaveLength(200);
  });
});
