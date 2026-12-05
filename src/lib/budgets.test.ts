import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  BUDGET_ERROR,
  BUDGET_TOO_BIG,
  budgetInputText,
  categoryStatus,
  loadBudgets,
  saveBudgets,
  totalBudget,
  totalStatus,
  budgetedSpent,
  validateBudgets,
} from "./budgets";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("validateBudgets", () => {
  it("skips empty inputs and parses amounts", () => {
    expect(validateBudgets({ מכולת: "1200", רכב: " 50.5 ", בית: "" })).toEqual({
      ok: true,
      value: { מכולת: 120000, רכב: 5050 },
    });
    expect(validateBudgets({})).toEqual({ ok: true, value: {} });
  });
  it("says too big for a huge amount", () => {
    expect(validateBudgets({ בית: "99999999" })).toEqual({ ok: false, errors: { בית: BUDGET_TOO_BIG } });
  });
  it("reports bad inputs per category", () => {
    expect(validateBudgets({ מכולת: "abc", רכב: "0", בית: "10" })).toEqual({
      ok: false,
      errors: { מכולת: BUDGET_ERROR, רכב: BUDGET_ERROR },
    });
  });
});

describe("saveBudgets / loadBudgets", () => {
  it("loads nothing when never saved", async () => {
    expect(await loadBudgets(getDb())).toEqual({});
  });
  it("saves and replaces", async () => {
    const db = getDb();
    expect(await saveBudgets(db, { מכולת: "100", רכב: "20" })).toEqual({ ok: true });
    expect(await loadBudgets(db)).toEqual({ מכולת: 10000, רכב: 2000 });
    await saveBudgets(db, { מכולת: "5" });
    expect(await loadBudgets(db)).toEqual({ מכולת: 500 });
  });
  it("does not save invalid input", async () => {
    const db = getDb();
    expect(await saveBudgets(db, { מכולת: "x" })).toEqual({ ok: false, errors: { מכולת: BUDGET_ERROR } });
    expect(await loadBudgets(db)).toEqual({});
  });
  it("ignores unknown or bad stored values", async () => {
    const db = getDb();
    await db.repo("budgets").set("household", { מכולת: 100, רכב: -5, בית: "x", פיצה: 3 });
    expect(await loadBudgets(db)).toEqual({ מכולת: 100 });
  });
});

describe("budgetInputText", () => {
  it("formats for the input", () => {
    expect(budgetInputText(undefined)).toBe("");
    expect(budgetInputText(120000)).toBe("1200");
    expect(budgetInputText(5050)).toBe("50.50");
  });
});

describe("categoryStatus", () => {
  it("under budget", () => {
    expect(categoryStatus(2500, 10000)).toEqual({ text: "₪25 מתוך ₪100", over: false, ratio: 0.25 });
  });
  it("exactly on budget is not over", () => {
    expect(categoryStatus(10000, 10000)).toEqual({ text: "₪100 מתוך ₪100", over: false, ratio: 1 });
  });
  it("over budget", () => {
    expect(categoryStatus(15050, 10000)).toEqual({ text: "חריגה של ₪50.50", over: true, ratio: 1 });
  });
});

describe("totalStatus", () => {
  it("sums budgets", () => {
    expect(totalBudget({ מכולת: 100, רכב: 200 })).toBe(300);
    expect(totalBudget({})).toBe(0);
    expect(totalBudget({ מכולת: undefined })).toBe(0);
  });
  it("is undefined without budgets", () => {
    expect(totalStatus(500, {})).toBeUndefined();
  });
  it("shows what is left or the overrun", () => {
    const b = { מכולת: 10000, רכב: 5000 };
    expect(totalStatus(4000, b)).toEqual({ text: "נשאר ₪110 מהתקציב", over: false });
    expect(totalStatus(15000, b)).toEqual({ text: "נשאר ₪0 מהתקציב", over: false });
    expect(totalStatus(16000, b)).toEqual({ text: "חריגה של ₪10", over: true });
  });
});

describe("budgetedSpent", () => {
  const e = (category: string, amount: number) => ({ category, amount }) as never;
  it("counts only categories with a budget", () => {
    const list = [e("בית", 25000), e("בית", 25000), e("מכולת", 3000)];
    expect(budgetedSpent(list, { מכולת: 10000 })).toBe(3000);
    expect(budgetedSpent(list, {})).toBe(0);
    expect(budgetedSpent(list, { בית: 0 })).toBe(0);
  });
});
