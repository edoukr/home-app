import { describe, expect, it } from "vitest";
import {
  buildCategoryView,
  buildMonthView,
  categoryShares,
  categoryHref,
  payerColor,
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
    expect(v).toMatchObject({ total: "₪0", count: 0, summary: "אין הוצאות החודש", payers: [], categories: [], shares: [], recent: [], earlier: [] });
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
    expect(v.earlier.map((d) => [d.label, d.items.length, d.continued])).toEqual([["2 במרץ", 1, false]]);
    expect(v.recent.map((d) => [d.label, d.items.length])).toEqual([
      ["היום", 2],
      ["אתמול", 1],
    ]);
    // newest first inside a day
    expect(v.recent[0].items.map((i) => [i.note, i.who])).toEqual([
      ["", "bob"],
      ["חלב", "דנה"],
    ]);
    expect(v.recent[0].items[0]).toMatchObject({ category: "רכב", amount: "₪25.50" });
  });

  it("titles a row by its note, else its category", () => {
    const list = [
      exp({ id: "a", category: "מכולת", note: "רמי לוי", date: "2026-03-10", createdAt: "2026-03-10T09:00:00Z" }),
      exp({ id: "b", category: "רכב", note: "", date: "2026-03-10", createdAt: "2026-03-10T08:00:00Z" }),
    ];
    const items = buildMonthView("2026-03", list, [], names, "2026-03-10").recent[0].items;
    expect(items.map((i) => [i.title, i.sub])).toEqual([
      ["רמי לוי", "מכולת · דנה"],
      ["רכב", "דנה"],
    ]);
  });

  it("in the category view the small line is just who paid", () => {
    const list = [exp({ category: "מכולת", note: "רמי לוי" })];
    const v = buildCategoryView(list, "מכולת", names, "2026-03-10");
    expect(v?.days[0].items[0]).toMatchObject({ title: "רמי לוי", sub: "דנה" });
  });

  it("shows every category, sorted by amount", () => {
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
    expect(cats.map((c) => c.name)).toEqual(["מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "בריאות", "בילויים", "אחר"]);
    expect(cats.at(-1)?.amount).toBe("₪0.50");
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
      "הוצאה אחת · בדיוק כמו באוקטובר",
    );
    expect(buildMonthView("2026-11", [exp({ amount: 100 })], [exp({ amount: 300, date: "2026-10-28" })], {}, "2026-12-04").summary).toBe(
      "הוצאה אחת · ₪2 פחות מאוקטובר",
    );
  });

  it("does not count spending in unbudgeted categories as an overrun", () => {
    const list = [exp({ category: "בית", amount: 25000 }), exp({ category: "בית", amount: 25000 })];
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10", { מכולת: 10000 });
    expect(v.budgetLine).toEqual({ text: "בתקציב: ₪0 מתוך ₪100 · נשארו ₪100 ל-21 ימים", over: false });
  });

  it("lists every category, none folded into אחר", () => {
    const list = [
      exp({ category: "מכולת", amount: 700 }),
      exp({ category: "חשבונות", amount: 600 }),
      exp({ category: "בית", amount: 500 }),
      exp({ category: "רכב", amount: 400 }),
      exp({ category: "אוכל בחוץ", amount: 300 }),
      exp({ category: "בריאות", amount: 200 }),
      exp({ category: "בילויים", amount: 100 }),
    ];
    const all = buildMonthView("2026-03", list, [], {}, "2026-03-10", { אחר: 1000 }).categories;
    expect(all.map((c) => c.name)).toEqual(["מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "בריאות", "בילויים", "אחר"]);
    expect(all.at(-1)?.amount).toBe("₪0 מתוך ₪10");
    expect(buildMonthView("2026-03", list, [], {}, "2026-03-10").categories).toHaveLength(7);
  });

  it("payer colors follow the allowlist order, not the amount", () => {
    const list = [
      exp({ id: "a", paidBy: "Dafna@x.com", amount: 9000 }),
      exp({ id: "b", paidBy: "edo@x.com", amount: 100 }),
      exp({ id: "c", paidBy: "guest@x.com", amount: 50 }),
    ];
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10", {}, ["edo@x.com", "dafna@x.com"]);
    expect(v.payers.map((p) => [p.key, p.color])).toEqual([["Dafna@x.com", 1], ["edo@x.com", 0], ["guest@x.com", 2]]);
    expect(payerColor("x", ["a", "b", "c", "d", "x"])).toBe(2);
    const only = buildMonthView("2026-03", [list[1]], [], {}, "2026-03-10", {}, ["edo@x.com", "dafna@x.com"]);
    expect(only.payers[0].color).toBe(0);
  });

  it("recent has the newest three rows", () => {
    const list = Array.from({ length: 7 }, (_, i) => exp({ id: "e" + i, date: "2026-03-0" + (i + 1) }));
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10");
    expect(v.recent.flatMap((d) => d.items.map((r) => r.id))).toEqual(["e6", "e5", "e4"]);
    expect(v.earlier.flatMap((d) => d.items.map((r) => r.id))).toEqual(["e3", "e2", "e1", "e0"]);
    expect(v.earlier[0].continued).toBe(false);
  });

  it("a day cut between recent and earlier is marked continued", () => {
    const list = Array.from({ length: 7 }, (_, i) =>
      exp({ id: "e" + i, date: "2026-03-10", createdAt: "2026-03-10T0" + i + ":00:00Z" }),
    );
    const v = buildMonthView("2026-03", list, [], {}, "2026-03-10");
    expect(v.recent).toHaveLength(1);
    expect(v.recent[0].items).toHaveLength(3);
    expect(v.earlier[0]).toMatchObject({ continued: true, label: "היום" });
    expect(v.earlier[0].items).toHaveLength(4);
  });

  it("shares: biggest first, five parts plus the rest, none when nothing is spent", () => {
    const cats = ["מכולת", "בית", "רכב", "בריאות", "חשבונות", "בילויים", "אחר"] as const;
    const list = cats.map((category, i) => exp({ id: "s" + i, category, amount: (7 - i) * 100 }));
    const shares = categoryShares(list);
    expect(shares.map((s) => s.name)).toEqual(["מכולת", "בית", "רכב", "בריאות", "חשבונות", "שאר"]);
    expect(shares.reduce((t, s) => t + s.share, 0)).toBeCloseTo(1);
    expect(shares[0].share).toBeCloseTo(700 / 2800);
    expect(categoryShares(list.slice(0, 2)).map((s) => s.name)).toEqual(["מכולת", "בית"]);
    expect(categoryShares([])).toEqual([]);
    expect(categoryShares([exp({ id: "z", amount: 0 })])).toEqual([]);
    expect(buildMonthView("2026-03", list, [], {}, "2026-03-10").shares).toHaveLength(6);
  });

  it("one category view and its link", () => {
    const list = [exp({ id: "a", category: "חשבונות", amount: 185000 }), exp({ id: "b", category: "בית", amount: 100 })];
    const v = buildCategoryView(list, "חשבונות", {}, "2026-03-10")!;
    expect(v).toMatchObject({ category: "חשבונות", title: "חשבונות · ₪1,850", count: 1 });
    expect(v.days[0].items.map((i) => i.id)).toEqual(["a"]);
    expect(buildCategoryView(list, "בריאות", {}, "2026-03-10")?.count).toBe(0);
    expect(buildCategoryView(list, "nope", {}, "2026-03-10")).toBeUndefined();
    expect(buildCategoryView(list, undefined, {}, "2026-03-10")).toBeUndefined();
    expect(categoryHref("2026-03", "חשבונות", "2026-03")).toBe("/expenses?cat=%D7%97%D7%A9%D7%91%D7%95%D7%A0%D7%95%D7%AA");
    expect(categoryHref("2026-02", "בית", "2026-03")).toContain("month=2026-02&cat=");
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
    expect(v.recent[0].items.map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("summary variants", () => {
    const one = [exp({ amount: 1000 })];
    const prev = (amount: number) => [exp({ amount, date: "2026-02-01" })];
    const s = (cur: Expense[], p: Expense[]) => buildMonthView("2026-03", cur, p, {}, "2026-03-10").summary;
    expect(s(one, [])).toBe("הוצאה אחת החודש");
    expect(s(one, prev(1000))).toBe("הוצאה אחת עד 10 במרץ · בדיוק כמו אותה נקודה בפברואר");
    expect(s(one, prev(500))).toBe("הוצאה אחת עד 10 במרץ · ₪5 יותר מאותה נקודה בפברואר");
    expect(s([], prev(500))).toBe("אין הוצאות החודש");
    // Past or future month: never "this month".
    const past = (cur: Expense[]) => buildMonthView("2026-02", cur, [], {}, "2026-03-10").summary;
    const future = (cur: Expense[]) => buildMonthView("2026-05", cur, [], {}, "2026-03-10").summary;
    expect(past([])).toBe("אין הוצאות");
    expect(past(one)).toBe("הוצאה אחת");
    expect(past([...one, ...one, ...one])).toBe("3 הוצאות");
    expect(future(one)).toBe("הוצאה אחת");
  });
});
