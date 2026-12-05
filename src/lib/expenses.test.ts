import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  CATEGORIES,
  ERRORS,
  MAX_NOTE_LENGTH,
  isTooBigAmount,
  addExpense,
  deleteExpense,
  getExpense,
  listMonthExpenses,
  updateExpense,
  isCategory,
  isValidDate,
  parseAmountToAgorot,
  todayIso,
  validateExpense,
  type Expense,
} from "./expenses";

const NOW = new Date("2026-03-10T12:00:00Z");

describe("parseAmountToAgorot", () => {
  it.each([
    ["12", 1200],
    ["12.5", 1250],
    ["12.50", 1250],
    ["12,5", 1250],
    ["1,234.5", 123_450],
    ["1,234", 123_400],
    ["123,456.78", 12_345_678],
    [" 0.01 ", 1],
    ["1000000", 100_000_000],
  ])("accepts %s", (raw, agorot) => expect(parseAmountToAgorot(raw)).toBe(agorot));

  it("tells a too-big amount apart from a bad one", () => {
    expect(isTooBigAmount("99999999999")).toBe(true);
    expect(isTooBigAmount("1000000.01")).toBe(true);
    expect(isTooBigAmount("1000000")).toBe(false);
    expect(isTooBigAmount("abc")).toBe(false);
    expect(validateExpense({ amount: "99999999999", category: "בית" })).toMatchObject({
      ok: false,
      errors: { amount: ERRORS.amountTooBig },
    });
  });

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1.", ".5", "1e3", "1000000.01", "1,2345", ",234", "1,234.567"])("rejects %j", (raw) =>
    expect(parseAmountToAgorot(raw)).toBeUndefined(),
  );
});

describe("isCategory", () => {
  it("knows all categories and nothing else", () => {
    expect(CATEGORIES).toHaveLength(8);
    for (const c of CATEGORIES) expect(isCategory(c)).toBe(true);
    expect(isCategory("אחר!")).toBe(false);
  });
});

describe("isValidDate", () => {
  it("checks format and calendar", () => {
    expect(isValidDate("2026-02-28")).toBe(true);
    expect(isValidDate("2028-02-29")).toBe(true);
    expect(isValidDate("2026-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("10/03/2026")).toBe(false);
  });
});

describe("todayIso", () => {
  it("uses the Israel date by default", () => {
    expect(todayIso(new Date("2026-03-10T22:30:00Z"))).toBe("2026-03-11");
  });
  it("accepts a time zone", () => {
    expect(todayIso(new Date("2026-03-10T22:30:00Z"), "UTC")).toBe("2026-03-10");
  });
});

describe("validateExpense", () => {
  it("accepts a full input", () => {
    expect(validateExpense({ amount: "45.9", category: "מכולת", note: " חלב ", date: "2026-03-01" }, NOW)).toEqual({
      ok: true,
      value: { amount: 4590, category: "מכולת", note: "חלב", date: "2026-03-01" },
    });
  });

  it("defaults note and date", () => {
    expect(validateExpense({ amount: "10", category: "אחר" }, NOW)).toEqual({
      ok: true,
      value: { amount: 1000, category: "אחר", note: "", date: "2026-03-10" },
    });
  });

  it("reports every bad field", () => {
    const result = validateExpense({ amount: "0", category: "x", date: "nope", note: "a".repeat(MAX_NOTE_LENGTH + 1) });
    expect(result).toEqual({
      ok: false,
      errors: { amount: ERRORS.amount, category: ERRORS.category, date: ERRORS.date, note: ERRORS.note },
    });
  });

  it("treats a missing input as invalid", () => {
    expect(validateExpense({})).toMatchObject({ ok: false, errors: { amount: ERRORS.amount, category: ERRORS.category } });
  });
});

describe("addExpense", () => {
  it("stores the expense with paidBy and agorot", async () => {
    const db = createMemoryDb();
    const result = await addExpense(db, "a@example.com", { amount: "12.3", category: "רכב" }, NOW);
    expect(result.ok).toBe(true);
    const saved = await db.repo<Expense>("expenses").list();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      amount: 1230,
      category: "רכב",
      note: "",
      date: "2026-03-10",
      paidBy: "a@example.com",
      createdAt: NOW.toISOString(),
    });
  });

  it("saves nothing when invalid", async () => {
    const db = createMemoryDb();
    const result = await addExpense(db, "a@example.com", { amount: "", category: "רכב" }, NOW);
    expect(result).toMatchObject({ ok: false, errors: { amount: ERRORS.amount } });
    expect(await db.repo<Expense>("expenses").list()).toHaveLength(0);
  });

  it("uses the current time by default", async () => {
    const db = createMemoryDb();
    const result = await addExpense(db, "a@example.com", { amount: "1", category: "בית" });
    expect(result.ok).toBe(true);
  });
});

describe("month, edit and delete", () => {
  it("lists one month only", async () => {
    const db = createMemoryDb();
    for (const date of ["2026-02-28", "2026-03-01", "2026-03-31", "2026-04-01"])
      await addExpense(db, "a@x.com", { amount: "1", category: "בית", date }, NOW);
    const list = await listMonthExpenses(db, "2026-03");
    expect(list.map((e) => e.date).sort()).toEqual(["2026-03-01", "2026-03-31"]);
  });

  it("updates and keeps who paid", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    const res = await updateExpense(db, added.expense.id, { amount: "9.5", category: "רכב", note: "דלק" }, NOW);
    expect(res).toEqual({ ok: true });
    expect(await getExpense(db, added.expense.id)).toMatchObject({
      amount: 950,
      category: "רכב",
      note: "דלק",
      paidBy: "a@x.com",
      createdAt: NOW.toISOString(),
    });
  });

  it("rejects bad edits and unknown ids", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    expect(await updateExpense(db, added.expense.id, { amount: "x", category: "בית" })).toMatchObject({
      ok: false,
      errors: { amount: ERRORS.amount },
    });
    expect((await getExpense(db, added.expense.id))?.amount).toBe(100);
    expect(await updateExpense(db, "nope", { amount: "1", category: "בית" })).toEqual({ ok: false, notFound: true });
  });

  it("uses the current time by default when editing", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" });
    if (!added.ok) throw new Error("setup");
    expect(await updateExpense(db, added.expense.id, { amount: "2", category: "בית" })).toEqual({ ok: true });
  });

  it("deletes", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    await deleteExpense(db, added.expense.id);
    expect(await getExpense(db, added.expense.id)).toBeUndefined();
  });
});
