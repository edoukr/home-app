import { describe, expect, it } from "vitest";
import {
  buildMonthView,
  dayLabel,
  formatShekel,
  monthName,
  monthOf,
  monthTitle,
  parseMonth,
  shiftMonth,
  addExpenseHref,
  lastDayOf,
  pastMonthDate,
} from "./expense-month";
import type { Expense } from "./expenses";

let n = 0;
function exp(p: Partial<Expense>): Expense {
  n += 1;
  return {
    id: `id${n}`,
    amount: 1000,
    category: "מכולת",
    note: "",
    date: "2026-03-10",
    paidBy: "a@x.com",
    createdAt: `2026-03-10T10:00:0${n % 10}Z`,
    ...p,
  };
}

describe("months", () => {
  it("parseMonth", () => {
    expect(parseMonth("2026-03")).toBe("2026-03");
    expect(parseMonth("2026-13")).toBeUndefined();
    expect(parseMonth("x")).toBeUndefined();
    expect(parseMonth(undefined)).toBeUndefined();
  });
  it("monthOf / names", () => {
    expect(monthOf("2026-03-10")).toBe("2026-03");
    expect(monthName("2026-03")).toBe("מרץ");
    expect(monthTitle("2026-04")).toBe("אפריל 2026");
  });
  it("shiftMonth crosses years", () => {
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2025-12", 1)).toBe("2026-01");
    expect(shiftMonth("2026-03", 0)).toBe("2026-03");
  });
});

describe("adding from a past month", () => {
  it("finds the last day of a month", () => {
    expect(lastDayOf("2026-11")).toBe("2026-11-30");
    expect(lastDayOf("2026-12")).toBe("2026-12-31");
    expect(lastDayOf("2028-02")).toBe("2028-02-29");
  });
  it("starts on the last day only for a past month", () => {
    expect(pastMonthDate("2026-11", "2026-12-05")).toBe("2026-11-30");
    expect(pastMonthDate("2026-12", "2026-12-05")).toBeUndefined();
    expect(pastMonthDate("2027-01", "2026-12-05")).toBeUndefined();
    expect(pastMonthDate("junk", "2026-12-05")).toBeUndefined();
    expect(pastMonthDate(undefined, "2026-12-05")).toBeUndefined();
    expect(pastMonthDate(["2026-11"], "2026-12-05")).toBeUndefined();
  });
  it("links the add button with the month and the way back", () => {
    expect(addExpenseHref("2026-12", "2026-12-05")).toBe("/expenses/new");
    expect(addExpenseHref("2026-11", "2026-12-05")).toBe(
      "/expenses/new?month=2026-11&from=%2Fexpenses%3Fmonth%3D2026-11",
    );
  });
});

describe("formatShekel", () => {
  it("hides agorot when whole", () => {
    expect(formatShekel(0)).toBe("₪0");
    expect(formatShekel(123400)).toBe("₪1,234");
  });
  it("shows two digits otherwise", () => {
    expect(formatShekel(4590)).toBe("₪45.90");
    expect(formatShekel(123450)).toBe("₪1,234.50");
  });
});

describe("dayLabel", () => {
  const today = "2026-03-10";
  it("היום / אתמול", () => {
    expect(dayLabel("2026-03-10", today)).toBe("היום");
    expect(dayLabel("2026-03-09", today)).toBe("אתמול");
    expect(dayLabel("2026-03-01", "2026-03-02")).toBe("אתמול");
  });
  it("date, with year only when it differs", () => {
    expect(dayLabel("2026-03-05", today)).toBe("5 במרץ");
    expect(dayLabel("2025-12-31", today)).toBe("31 בדצמבר 2025");
  });
});

describe("buildMonthView", () => {
  const names = { "a@x.com": "דנה" };

  it("is empty with no expenses", () => {
    const v = buildMonthView("2026-03", [], [], names, "2026-03-10");
    expect(v).toMatchObject({ total: "₪0", count: 0, summary: "אין הוצאות החודש", payers: [], categories: [], days: [] });
  });

  it("totals, delta, split, categories and days", () => {
    const march = [
      exp({ amount: 5000, category: "מכולת", note: "חלב", date: "2026-03-10", createdAt: "2026-03-10T08:00:00Z" }),
      exp({ amount: 2550, category: "רכב", date: "2026-03-10", paidBy: "bob@x.com", createdAt: "2026-03-10T09:00:00Z" }),
      exp({ amount: 1000, category: "בית", date: "2026-03-09" }),
      exp({ amount: 1000, category: "אחר", date: "2026-03-02" }),
    ];
    const feb = [exp({ amount: 20000, date: "2026-02-10" })];
    const v = buildMonthView("2026-03", march, feb, names, "2026-03-10");
    expect(v.total).toBe("₪95.50");
    expect(v.summary).toBe("4 הוצאות עד 10 במרץ · ₪104.50 פחות מאותה נקודה בפברואר");
    expect(v.payers.map((p) => [p.name, p.amount])).toEqual([
      ["דנה", "₪70"],
      ["bob", "₪25.50"],
    ]);
    expect(v.payers[0].share).toBeCloseTo(7000 / 9550);
    expect(v.categories).toEqual([
      { name: "מכולת", amount: "₪50", ratio: 1, over: false },
      { name: "רכב", amount: "₪25.50", ratio: 0.51, over: false },
      { name: "בית", amount: "₪10", ratio: 0.2, over: false },
      { name: "אחר", amount: "₪10", ratio: 0.2, over: false },
    ]);
    expect(v.days.map((d) => [d.label, d.items.length])).toEqual([
      ["היום", 2],
      ["אתמול", 1],
      ["2 במרץ", 1],
    ]);
    // newest first inside a day
    expect(v.days[0].items.map((i) => i.detail)).toEqual(["bob", "חלב · דנה"]);
    expect(v.days[0].items[0]).toMatchObject({ category: "רכב", amount: "₪25.50" });
  });

  it("keeps the top 5 and folds the rest into אחר", () => {
    const list = [
      exp({ category: "מכולת", amount: 700 }),
      exp({ category: "חשבונות", amount: 600 }),
      exp({ category: "בית", amount: 500 }),
      exp({ category: "רכב", amount: 400 }),
      exp({ category: "אוכל בחוץ", amount: 300 }),
      exp({ category: "בריאות", amount: 200 }),
      exp({ category: "בילויים", amount: 100 }),
      exp({ category: "אחר", amount: 50 }),
    ];
    const cats = buildMonthView("2026-03", list, [], {}, "2026-03-10").categories;
    expect(cats.map((c) => c.name)).toEqual(["מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "אחר"]);
    expect(cats.at(-1)?.amount).toBe("₪3.50");
  });

  it("shows budget status per category and for the month", () => {
    const list = [
      exp({ category: "מכולת", amount: 5000 }),
      exp({ category: "רכב", amount: 12000 }),
      exp({ category: "בית", amount: 700 }),
    ];
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10", { מכולת: 10000, רכב: 10000, בריאות: 2000 });
    expect(v.categories).toEqual([
      { name: "רכב", amount: "חריגה של ₪20", ratio: 1, over: true },
      { name: "מכולת", amount: "₪50 מתוך ₪100", ratio: 0.5, over: false },
      { name: "בית", amount: "₪7", ratio: 7 / 120, over: false },
      { name: "בריאות", amount: "₪0 מתוך ₪20", ratio: 0, over: false },
    ]);
    expect(v.budgetLine).toEqual({ text: "בתקציב: ₪170 מתוך ₪220 · נשארו ₪50 ל-21 ימים", over: false });
  });

  it("budget line on a past month has no days left", () => {
    const v = buildMonthView("2026-02", [exp({ category: "מכולת", amount: 5000 })], [], {}, "2026-03-10", { מכולת: 10000 });
    expect(v.budgetLine).toEqual({ text: "נשאר ₪50 מהתקציב", over: false });
  });

  it("budget line days left: one day, last day", () => {
    const b = { מכולת: 10000 };
    const line = (today: string) => buildMonthView("2026-03", [], [], {}, today, b).budgetLine?.text;
    expect(line("2026-03-30")).toBe("בתקציב: ₪0 מתוך ₪100 · נשארו ₪100 ליום אחד");
    expect(line("2026-03-31")).toBe("בתקציב: ₪0 מתוך ₪100 · נשארו ₪100 (היום האחרון)");
  });

  it("compares with the same dates last month, and the whole month for a past month", () => {
    const cur = [exp({ amount: 10000, date: "2026-12-03" })];
    const nov = [
      exp({ amount: 5000, date: "2026-11-04" }),
      exp({ amount: 90000, date: "2026-11-05" }),
    ];
    expect(buildMonthView("2026-12", cur, nov, {}, "2026-12-04").summary).toBe(
      "הוצאה אחת עד 4 בדצמבר · ₪50 יותר מאותה נקודה בנובמבר",
    );
    expect(buildMonthView("2026-12", cur, [exp({ amount: 10000, date: "2026-11-02" })], {}, "2026-12-04").summary).toBe(
      "הוצאה אחת עד 4 בדצמבר · בדיוק כמו אותה נקודה בנובמבר",
    );
    // March 31 vs February: every February date counts.
    expect(buildMonthView("2026-03", [exp({ amount: 100 })], [exp({ amount: 300, date: "2026-02-28" })], {}, "2026-03-31").summary).toBe(
      "הוצאה אחת עד 31 במרץ · ₪2 פחות מאותה נקודה בפברואר",
    );
    expect(buildMonthView("2026-11", [exp({ amount: 300 })], [exp({ amount: 300, date: "2026-10-28" })], {}, "2026-12-04").summary).toBe(
      "הוצאה אחת החודש · בדיוק כמו באוקטובר",
    );
    expect(buildMonthView("2026-11", [exp({ amount: 100 })], [exp({ amount: 300, date: "2026-10-28" })], {}, "2026-12-04").summary).toBe(
      "הוצאה אחת החודש · ₪2 פחות מאוקטובר",
    );
  });

  it("does not count spending in unbudgeted categories as an overrun", () => {
    const list = [exp({ category: "בית", amount: 25000 }), exp({ category: "בית", amount: 25000 })];
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10", { מכולת: 10000 });
    expect(v.budgetLine).toEqual({ text: "בתקציב: ₪0 מתוך ₪100 · נשארו ₪100 ל-21 ימים", over: false });
  });

  it("budgeted categories are not folded, and a budget on אחר stops folding", () => {
    const list = [
      exp({ category: "מכולת", amount: 700 }),
      exp({ category: "חשבונות", amount: 600 }),
      exp({ category: "בית", amount: 500 }),
      exp({ category: "רכב", amount: 400 }),
      exp({ category: "אוכל בחוץ", amount: 300 }),
      exp({ category: "בריאות", amount: 200 }),
      exp({ category: "בילויים", amount: 100 }),
    ];
    const kept = buildMonthView("2026-03", list, [], {}, "2026-03-10", { בילויים: 1000 }).categories;
    expect(kept.map((c) => c.name)).toEqual(["מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "בילויים", "אחר"]);
    expect(kept.at(-1)?.amount).toBe("₪2");
    const all = buildMonthView("2026-03", list, [], {}, "2026-03-10", { אחר: 1000 }).categories;
    expect(all.map((c) => c.name)).toEqual([
      "מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "בריאות", "בילויים", "אחר",
    ]);
    expect(all.at(-1)?.amount).toBe("₪0 מתוך ₪10");
  });

  it("breaks category ties by the fixed category order", () => {
    const list = [exp({ category: "בית", amount: 100 }), exp({ category: "מכולת", amount: 100 })];
    expect(buildMonthView("2026-03", list, [], {}, "2026-03-10").categories.map((c) => c.name)).toEqual(["מכולת", "בית"]);
  });

  it("breaks payer ties by email and day ties by id", () => {
    const same = { createdAt: "2026-03-10T08:00:00Z" };
    const list = [
      exp({ id: "b", paidBy: "z@x.com", ...same }),
      exp({ id: "a", paidBy: "m@x.com", ...same }),
    ];
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10");
    expect(v.payers.map((p) => p.name)).toEqual(["m", "z"]);
    expect(v.days[0].items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("summary variants", () => {
    const one = [exp({ amount: 1000 })];
    const prev = (amount: number) => [exp({ amount, date: "2026-02-01" })];
    const s = (cur: Expense[], p: Expense[]) => buildMonthView("2026-03", cur, p, {}, "2026-03-10").summary;
    expect(s(one, [])).toBe("הוצאה אחת החודש");
    expect(s(one, prev(1000))).toBe("הוצאה אחת עד 10 במרץ · בדיוק כמו אותה נקודה בפברואר");
    expect(s(one, prev(500))).toBe("הוצאה אחת עד 10 במרץ · ₪5 יותר מאותה נקודה בפברואר");
    expect(s([], prev(500))).toBe("אין הוצאות החודש");
  });
});
