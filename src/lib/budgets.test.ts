import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  BUDGET_ERROR,
  BUDGET_TOO_BIG,
  budgetHints,
  budgetInputText,
  categoryStatus,
  fillFromAverage,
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

describe("budgetHints", () => {
  const e = (date: string, amount: number, category = "מכולת") => ({ date, amount, category: category as "מכולת" });

  it("averages the months with data (up to 3), skips the running month, rounds to ₪50", () => {
    const hints = budgetHints(
      [e("2026-12-02", 99900), e("2026-11-05", 12000), e("2026-10-05", 20000), e("2026-08-01", 90000)],
      "2026-12",
    );
    // Nov 120 + Oct 200 -> average 160 -> suggested 150. August is outside the 3 months.
    expect(hints["מכולת"]).toEqual({ suggested: 15000, text: "ממוצע ₪160 · חודש שעבר ₪120" });
  });

  it("crosses the year and handles a gap in the last month", () => {
    const hints = budgetHints([e("2026-11-05", 7000), e("2026-10-31", 7000)], "2027-01");
    expect(hints["מכולת"].text).toBe("ממוצע ₪70 · חודש שעבר ₪0");
    expect(hints["מכולת"].suggested).toBe(5000);
  });

  it("has no suggestion without history or when it rounds to zero", () => {
    const hints = budgetHints([e("2026-11-05", 1000, "רכב")], "2026-12");
    expect(hints["מכולת"]).toEqual({ text: "" });
    expect(hints["רכב"]).toEqual({ suggested: undefined, text: "ממוצע ₪10 · חודש שעבר ₪10" });
  });
});

describe("fillFromAverage", () => {
  it("fills suggestions and keeps the rest", () => {
    const next = fillFromAverage(
      { מכולת: { suggested: 15000, text: "x" }, רכב: { text: "" }, בית: { suggested: undefined, text: "y" } },
      { מכולת: "", רכב: "30", בית: "5" },
    );
    expect(next).toEqual({ מכולת: "150", רכב: "30", בית: "5" });
  });
});
