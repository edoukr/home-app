import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  DAY_MS,
  getChore,
  linkExpenses,
  loadChores,
  markDone,
  restoreLog,
  undoLog,
  undoLogFull,
  undoneText,
  type Chore,
  type ChoreLog,
} from "./chores";
import { addExpense, getExpense } from "./expenses";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-02, 12:00 in Jerusalem (UTC+2).
const NOW = Date.parse("2026-12-02T10:00:00Z");

async function ordered() {
  const db = getDb();
  await loadChores(db, NOW);
  const added = await addExpense(db, "a@x.com", { amount: "412.30", category: "מכולת", note: "חלב" }, new Date(NOW));
  const expense = (added as Extract<typeof added, { ok: true }>).expense;
  const done = (await markDone(db, "starter-0", "a@x.com", NOW))!;
  await linkExpenses(db, done.logId, [expense.id]);
  return { db, expense, logId: done.logId };
}

describe("undoing a log that made expenses", () => {
  it("says what was removed", async () => {
    const { db, expense, logId } = await ordered();
    const undone = (await undoLogFull(db, logId, "a@x.com"))!;
    expect(undone.expenses).toEqual([expense]);
    expect(undone.log.id).toBe(logId);
    expect(await getExpense(db, expense.id)).toBeUndefined();
    expect(await undoLogFull(db, logId)).toBeUndefined();
    expect(await undoLog(db, logId)).toBe(false);
  });

  it("skips an expense that is already gone", async () => {
    const { db, expense, logId } = await ordered();
    await db.repo("expenses").delete(expense.id);
    expect((await undoLogFull(db, logId))!.expenses).toEqual([]);
  });

  it("restoreLog brings the log, the expense and the chore time back", async () => {
    const { db, expense, logId } = await ordered();
    const before = (await getChore(db, "starter-0"))!.lastDoneAt;
    const undone = (await undoLogFull(db, logId, "a@x.com"))!;
    expect(await restoreLog(db, undone, "a@x.com")).toBe(true);
    expect(await getExpense(db, expense.id)).toBeDefined();
    expect((await db.repo<ChoreLog>("chore-log").get(logId))?.expenseIds).toEqual([expense.id]);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(before);
    // Back already: nothing more to do.
    expect(await restoreLog(db, undone)).toBe(false);
  });

  it("restoreLog keeps a newer chore time, and works when the chore is gone", async () => {
    const { db, logId } = await ordered();
    const undone = (await undoLogFull(db, logId))!;
    await db.repo<Chore>("chores").mutate("starter-0", () => ({ lastDoneAt: NOW + DAY_MS }));
    expect(await restoreLog(db, undone)).toBe(true);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(NOW + DAY_MS);
    await db.repo("chores").delete("starter-0");
    await db.repo("chore-log").delete(logId);
    expect(await restoreLog(db, undone)).toBe(true);
  });

  it("restoreLog sets a chore that had no time", async () => {
    const { db, logId } = await ordered();
    const undone = (await undoLogFull(db, logId))!;
    await db.repo<Chore>("chores").mutate("starter-0", () => ({ lastDoneAt: null }));
    await restoreLog(db, undone);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(undone.log.doneAt);
  });

  it("restoreLog refuses bad input", async () => {
    const { db, logId } = await ordered();
    const { log, expenses } = (await undoLogFull(db, logId))!;
    const bad: unknown[] = [
      null,
      "x",
      {},
      { log, expenses: "no" },
      { log, expenses: [{ id: "x" }] },
      { log: null, expenses },
      { log: "x", expenses },
      { log: { ...log, id: "" }, expenses },
      { log: { ...log, id: "a/b" }, expenses },
      { log: { ...log, choreId: 5 }, expenses },
      { log: { ...log, doneAt: "1" }, expenses },
      { log: { ...log, doneAt: Infinity }, expenses },
      { log: { ...log, by: 1 }, expenses },
      { log: { ...log, card: "yes" }, expenses },
      { log: { ...log, previous: "1" }, expenses },
      { log: { ...log, previous: NaN }, expenses },
      { log: { ...log, expenseIds: "x" }, expenses },
      { log: { ...log, expenseIds: [""] }, expenses },
    ];
    for (const value of bad) expect(await restoreLog(db, value)).toBe(false);
    expect(await db.repo("chore-log").get(logId)).toBeUndefined();
  });

  it("restoreLog accepts a log with or without previous and expenses", async () => {
    const db = getDb();
    const log = { id: "l1", choreId: "gone", doneAt: NOW, by: "a@x.com", card: false, previous: null };
    expect(await restoreLog(db, { log, expenses: [] })).toBe(true);
    expect((await db.repo<ChoreLog>("chore-log").get("l1"))?.previous).toBeNull();
    const bare = { id: "l2", choreId: "gone", doneAt: NOW, by: "a@x.com", card: false };
    expect(await restoreLog(db, { log: bare, expenses: [] })).toBe(true);
  });

  it("undoneText names the money, or nothing", async () => {
    const { expense } = await ordered();
    expect(undoneText("הזמנת סופר", [expense])).toBe("הזמנת סופר בוטלה · נמחקה הוצאה ₪412.30");
    expect(undoneText("הזמנת סופר", [expense, { ...expense, id: "2", amount: 10000 }])).toBe(
      "הזמנת סופר בוטלה · נמחקו 2 הוצאות ₪512.30",
    );
    expect(undoneText("x", [])).toBeUndefined();
  });
});
