import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addProject,
  addProjectItem,
  buyProjectItem,
  deleteProjectItem,
  listProjectItems,
  restoreProjectItem,
  updateProjectItem,
} from "./projects";

type Row = { id: string; amount: number; category: string; note: string };

describe("a bought project item and its expense stay one purchase (#1267)", () => {
  beforeEach(() => {
    process.env.DATA_BACKEND = "memory";
    resetDb();
  });

  async function setup() {
    const db = getDb();
    const p = await addProject(db, { name: "אמבטיה", status: "בעבודה" });
    if (!p.ok) throw new Error("project");
    const i = await addProjectItem(db, p.project.id, "buy", { text: "דבק אריחים", price: "180" });
    if (!i.ok) throw new Error("item");
    await buyProjectItem(db, p.project.id, i.item.id, "200", "a@x.com");
    return { db, pid: p.project.id, id: i.item.id };
  }
  const expenses = (db: ReturnType<typeof getDb>) => db.repo<Row>("expenses").list();

  it.each([
    ["250", 25000],
    ["250.5", 25050],
    ["1,250", 125000],
  ])("editing the price to %s updates the expense", async (typed, agorot) => {
    const { db, pid, id } = await setup();
    expect(await updateProjectItem(db, pid, id, { text: "דבק אריחים", price: typed })).toEqual({ ok: true });
    const all = await expenses(db);
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ amount: agorot, note: "פרויקט: אמבטיה · דבק אריחים" });
  });

  it("renaming updates the note and keeps the amount when the price is cleared", async () => {
    const { db, pid, id } = await setup();
    await updateProjectItem(db, pid, id, { text: "דבק גמיש", price: "" });
    expect((await expenses(db))[0]).toMatchObject({ amount: 20000, note: "פרויקט: אמבטיה · דבק גמיש" });
  });

  it("leaves an expense that was changed into something else, or is gone", async () => {
    const { db, pid, id } = await setup();
    const [e] = await expenses(db);
    await db.repo("expenses").update(e.id, { category: "אחר" });
    await updateProjectItem(db, pid, id, { text: "דבק", price: "999" });
    expect((await expenses(db))[0]).toMatchObject({ amount: 20000, category: "אחר" });
    await db.repo("expenses").delete(e.id);
    expect(await updateProjectItem(db, pid, id, { text: "דבק", price: "5" })).toEqual({ ok: true });
    expect(await expenses(db)).toHaveLength(0);
  });

  it("deleting removes the expense and the undo puts both back", async () => {
    const { db, pid, id } = await setup();
    const gone = await deleteProjectItem(db, pid, id, "a@x.com");
    expect(await expenses(db)).toHaveLength(0);
    expect(gone?.expense).toMatchObject({ amount: 20000 });
    const wire = JSON.parse(JSON.stringify(gone));
    expect(await restoreProjectItem(db, pid, wire, "a@x.com")).toBe(true);
    expect(await expenses(db)).toHaveLength(1);
    expect((await listProjectItems(db, pid))[0]).toMatchObject({ done: true, expenseId: (await expenses(db))[0].id });
  });

  it("deleting leaves an expense that is not a project one", async () => {
    const { db, pid, id } = await setup();
    const [e] = await expenses(db);
    await db.repo("expenses").update(e.id, { category: "אחר" });
    const gone = await deleteProjectItem(db, pid, id);
    expect(gone?.expense).toBeUndefined();
    expect(await expenses(db)).toHaveLength(1);
  });

  it("restores an item whose expense was not sent without a dangling link", async () => {
    const { db, pid, id } = await setup();
    const gone = await deleteProjectItem(db, pid, id);
    const bare = { ...gone, expense: undefined };
    expect(await restoreProjectItem(db, pid, bare)).toBe(true);
    expect((await listProjectItems(db, pid))[0].expenseId).toBe("");
    expect(await expenses(db)).toHaveLength(0);
  });
});
