import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  CATEGORIES,
  ERRORS,
  MAX_NOTE_LENGTH,
  addExpense,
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
    [" 0.01 ", 1],
    ["1000000", 100_000_000],
  ])("accepts %s", (raw, agorot) => expect(parseAmountToAgorot(raw)).toBe(agorot));

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1.", ".5", "1e3", "1000000.01"])("rejects %j", (raw) =>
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
