import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Expense } from "@/lib/expenses";
import { loadAllExpenses } from "./audit-expenses";

const NOW = new Date("2026-12-05T10:00:00Z");

async function setup() {
  const db = createMemoryDb();
  await db.repo("users").set("a@x.com", { name: "עדו כהן" });
  const repo = db.repo<Expense>("expenses");
  const add = (e: Partial<Expense>) =>
    repo.create({ amount: 1000, category: "מכולת", note: "", date: "2026-12-05", paidBy: "a@x.com", createdAt: "2026-12-05T08:00:00Z", ...e });
  await add({ note: "חלב ולחם", amount: 4590 });
  await add({ note: "דלק", category: "רכב", amount: 123450, date: "2019-01-02", paidBy: "b@x.com", source: "riseup" });
  await add({ category: "בית", amount: 5000, date: "2026-12-04", source: "gmail" });
  await add({ note: "קפה", date: "2026-12-05", createdAt: "2026-12-05T09:00:00Z" });
  return db;
}

describe("loadAllExpenses", () => {
  it("lists everything newest first, with no date limit, and totals it", async () => {
    const view = await loadAllExpenses(await setup(), {}, NOW);
    expect(view.rows.map((r) => r.title)).toEqual(["קפה", "חלב ולחם", "בית", "דלק"]);
    expect(view.rows[0]).toMatchObject({ date: "היום", amount: "₪10", source: "ידני" });
    expect(view.rows[2].date).toBe("אתמול");
    expect(view.rows[3]).toMatchObject({ date: "02/01/2019", source: "רייזאפ" });
    expect(view.total).toBe("₪1,340.40");
    expect(view.count).toBe(4);
    // Rule 4: the payer is never shown or filtered on.
    expect(view.rows[0]).not.toHaveProperty("who");
    expect(view).not.toHaveProperty("people");
  });

  it("filters by source and category, and ignores a payer filter", async () => {
    const db = await setup();
    expect((await loadAllExpenses(db, { person: "b" } as never, NOW)).count).toBe(4);
    expect((await loadAllExpenses(db, { source: "Gmail" }, NOW)).count).toBe(1);
    expect((await loadAllExpenses(db, { category: "רכב" }, NOW)).total).toBe("₪1,234.50");
    expect((await loadAllExpenses(db, { source: "x", category: "x" }, NOW)).count).toBe(4);
  });

  it("searches note, category and amount", async () => {
    const db = await setup();
    expect((await loadAllExpenses(db, { q: "חלב" }, NOW)).count).toBe(1);
    expect((await loadAllExpenses(db, { q: "בית" }, NOW)).count).toBe(1);
    expect((await loadAllExpenses(db, { q: "45.90" }, NOW)).count).toBe(1);
    expect((await loadAllExpenses(db, { q: "₪1,234.5" }, NOW)).count).toBe(1);
    expect((await loadAllExpenses(db, { q: "zzz" }, NOW)).count).toBe(0);
    expect((await loadAllExpenses(db, { q: "zzz" }, NOW)).total).toBe("₪0");
    expect((await loadAllExpenses(db, { q: "₪" }, NOW)).count).toBe(0);
  });
});
