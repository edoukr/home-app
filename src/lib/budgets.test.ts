import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  BUDGET_ERROR,
  BUDGET_TOO_BIG,
  budgetHints,
  budgetInputText,
  categoryStatus,
  fillFromAverage,
  suggestionPlaceholders,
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
  it("with loaded values, writes only changed categories and keeps the other person's", async () => {
    const db = getDb();
    // Edo and Dafna both opened an empty form. Edo saves רכב.
    await saveBudgets(db, { רכב: "600" }, "", new Date(), {});
    // Dafna's form still loaded empty; she sets בית only.
    expect(await saveBudgets(db, { בית: "900" }, "", new Date(), {})).toEqual({ ok: true });
    expect(await loadBudgets(db)).toEqual({ רכב: 60000, בית: 90000 });
  });
  it("with loaded values, clearing a field removes only that budget", async () => {
    const db = getDb();
    await saveBudgets(db, { רכב: "600", בית: "900" });
    await saveBudgets(db, { רכב: "", בית: "900" }, "", new Date(), { רכב: "600", בית: "900" });
    expect(await loadBudgets(db)).toEqual({ בית: 90000 });
  });
  it("with loaded values, untouched fields are not validated and spaces are not a change", async () => {
    const db = getDb();
    await db.repo("budgets").set("household", { רכב: 60000 });
    expect(await saveBudgets(db, { רכב: " 600 ", בית: "x" }, "", new Date(), { רכב: "600", בית: "x" })).toEqual({ ok: true });
    expect(await loadBudgets(db)).toEqual({ רכב: 60000 });
    expect(await saveBudgets(db, { בית: "x" }, "", new Date(), {})).toEqual({ ok: false, errors: { בית: BUDGET_ERROR } });
  });
  it("a stale prefilled form does not revert what the other person saved", async () => {
    const db = getDb();
    // Both opened with no budget; the boxes showed the average prefill.
    const shown = { מכולת: "550", חשבונות: "250" };
    await saveBudgets(db, { מכולת: "2000", חשבונות: "250" }, "", new Date(), {}, shown);
    // Edo changes only חשבונות.
    await saveBudgets(db, { מכולת: "550", חשבונות: "600" }, "", new Date(), {}, shown);
    expect(await loadBudgets(db)).toEqual({ מכולת: 200000, חשבונות: 60000 });
  });
  it("an untouched prefill is still saved when nobody saved that category", async () => {
    const db = getDb();
    await saveBudgets(db, { מכולת: "550", חשבונות: "250" }, "", new Date(), {}, { מכולת: "550", חשבונות: "250" });
    expect(await loadBudgets(db)).toEqual({ מכולת: 55000, חשבונות: 25000 });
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

  it("averages the months since the first expense (up to 3), skips the running month, rounds to ₪50", () => {
    const hints = budgetHints(
      [e("2026-12-02", 99900), e("2026-11-05", 12000), e("2026-10-05", 20000), e("2026-08-01", 90000)],
      "2026-12",
    );
    // First expense in the window is Oct: Nov 120 + Oct 200 over 2 months -> 160 -> 150. August is outside.
    expect(hints["מכולת"]).toEqual({ suggested: 15000, text: "ממוצע ₪160 בחודש (2 חודשים) · חודש שעבר ₪120" });
  });

  it("counts zero months after the first expense: one-off car test", () => {
    const hints = budgetHints([e("2026-09-10", 50000, "רכב")], "2026-12");
    expect(hints["רכב"]).toEqual({ suggested: 15000, text: "ממוצע ₪167 בחודש (3 חודשים) · חודש שעבר ₪0" });
  });

  it("uses the household's first expense in any category as the start", () => {
    const hints = budgetHints([e("2026-09-02", 1000, "בית"), e("2026-11-20", 36000)], "2026-12");
    expect(hints["מכולת"]).toEqual({ suggested: 10000, text: "ממוצע ₪120 בחודש (3 חודשים) · חודש שעבר ₪360" });
  });

  it("does not count months before the first expense", () => {
    const hints = budgetHints([e("2026-11-05", 7000)], "2026-12");
    expect(hints["מכולת"].text).toBe("ממוצע ₪70 בחודש (חודש אחד) · חודש שעבר ₪70");
  });

  it("crosses the year and handles a gap in the last month", () => {
    const hints = budgetHints([e("2026-11-05", 7000), e("2026-10-31", 7000)], "2027-01");
    expect(hints["מכולת"].text).toBe("ממוצע ₪47 בחודש (3 חודשים) · חודש שעבר ₪0");
    expect(hints["מכולת"].suggested).toBe(5000);
  });

  it("has no suggestion without history or when it rounds to zero", () => {
    const hints = budgetHints([e("2026-11-05", 1000, "רכב")], "2026-12");
    expect(hints["מכולת"]).toEqual({ text: "" });
    expect(hints["רכב"]).toEqual({ suggested: undefined, text: "ממוצע ₪10 בחודש (חודש אחד) · חודש שעבר ₪10" });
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

describe("suggestionPlaceholders", () => {
  const hints = { מכולת: { suggested: 15000, text: "x" }, רכב: { text: "" } };
  it("shows the average as a placeholder when nothing is saved", () => {
    expect(suggestionPlaceholders(hints, {})).toEqual({ מכולת: "150", רכב: "ללא תקציב" });
  });
  it("keeps the plain placeholder when budgets exist", () => {
    expect(suggestionPlaceholders(hints, { רכב: 5 })).toEqual({ מכולת: "ללא תקציב", רכב: "ללא תקציב" });
  });
});
