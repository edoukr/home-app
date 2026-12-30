import { describe, expect, it } from "vitest";
import { createMemoryDb } from "./db/memory";
import {
  buildTrendsView,
  listRangeExpenses,
  lookbackStart,
  parsePeriod,
  periodMonths,
  previousMonths,
  toTrendExpenses,
  trendsFor,
} from "./expense-trends";
import type { Expense } from "./expenses";

let n = 0;
function exp(date: string, amount: number, category: Expense["category"] = "מכולת"): Expense {
  n += 1;
  return { id: `id${n}`, amount, category, note: "", date, paidBy: "a@x.com", createdAt: "2026-01-01T00:00:00Z" };
}

describe("periods", () => {
  it("parsePeriod", () => {
    expect(parsePeriod("3")).toBe("3");
    expect(parsePeriod("year")).toBe("year");
    expect(parsePeriod("7")).toBe("6");
    expect(parsePeriod(undefined)).toBe("6");
  });

  it("periodMonths runs oldest to newest", () => {
    expect(periodMonths("3", "2026-02")).toEqual(["2025-12", "2026-01", "2026-02"]);
    expect(periodMonths("year", "2026-03")).toEqual(["2026-01", "2026-02", "2026-03"]);
    expect(periodMonths("12", "2026-12")).toHaveLength(12);
  });

  it("previousMonths", () => {
    expect(previousMonths("3", ["2026-01", "2026-02", "2026-03"])).toEqual(["2025-10", "2025-11", "2025-12"]);
    expect(previousMonths("year", ["2026-01", "2026-02"])).toEqual(["2025-01", "2025-02"]);
  });

  it("listRangeExpenses reads the whole range", async () => {
    const db = createMemoryDb();
    const repo = db.repo<Expense>("expenses");
    for (const d of ["2026-01-01", "2026-02-28", "2026-03-31", "2025-12-31", "2026-04-01"]) {
      await repo.create(exp(d, 100));
    }
    const list = await listRangeExpenses(db, "2026-01", "2026-03");
    expect(list.map((e) => e.date).sort()).toEqual(["2026-01-01", "2026-02-28", "2026-03-31"]);
  });
});

describe("one load for every period", () => {
  it("lookbackStart is 23 months before this month", () => {
    expect(lookbackStart("2026-12")).toBe("2025-01");
    expect(lookbackStart("2026-03")).toBe("2024-04");
  });

  it("toTrendExpenses keeps only what the screen needs", () => {
    expect(toTrendExpenses([exp("2026-01-05", 100, "רכב")])).toEqual([
      { date: "2026-01-05", amount: 100, category: "רכב" },
    ]);
  });

  it("trendsFor splits the period and the one before it", () => {
    const all = [exp("2026-12-01", 100), exp("2026-11-30", 300), exp("2026-08-31", 500), exp("2026-09-01", 700)];
    const v = trendsFor(toTrendExpenses(all), "3", "2026-12-05", "2026-10");
    expect(v.bars.map((b) => b.month)).toEqual(["2026-10", "2026-11", "2026-12"]);
    expect(v.total).toBe("₪4");
    expect(v.bars[0].selected).toBe(true);
    // Previous period is Jul-Sep, counted from Aug: 1200 over 2 months = 600. Now: (0 + 300) / 2 = 150.
    expect(v.versus?.text).toBe("75% פחות מהתקופה הקודמת");
  });
});

const months = ["2026-01", "2026-02", "2026-03", "2026-04"];

describe("buildTrendsView", () => {
  it("bars, average over finished months and the partial running month", () => {
    const expenses = [
      exp("2026-01-05", 10000),
      exp("2026-02-05", 20000),
      exp("2026-02-06", 5000, "רכב"),
      exp("2026-03-05", 30000),
      exp("2026-04-02", 7000),
    ];
    const v = buildTrendsView("6", months, expenses, [], "2026-04-03", "2026-02");
    expect(v.bars.map((b) => b.amount)).toEqual(["₪100", "₪250", "₪300", "₪70"]);
    expect(v.bars.map((b) => b.partial)).toEqual([false, false, false, true]);
    expect(v.bars.map((b) => b.selected)).toEqual([false, true, false, false]);
    expect(v.bars[1].top).toEqual([
      { name: "מכולת", amount: "₪200" },
      { name: "רכב", amount: "₪50" },
    ]);
    expect(v.bars[2].ratio).toBe(1);
    expect(v.average).toBe("₪217");
    expect(v.total).toBe("₪720");
    expect(v.averageRatio).toBeCloseTo(65000 / 3 / 30000);
    expect(v.versus).toBeUndefined();
    expect(v.insight).toBeUndefined();
    expect(v.empty).toBe(false);
    expect(v.comparable).toBe(true);
  });

  it("is empty with no expenses, and not comparable with only the running month", () => {
    const months = ["2026-03", "2026-04"];
    const none = buildTrendsView("3", months, [], [], "2026-04-03", undefined);
    expect(none.empty).toBe(true);
    expect(none.comparable).toBe(false);
    const running = buildTrendsView("3", months, [exp("2026-04-02", 5000)], [], "2026-04-03", undefined);
    expect(running.empty).toBe(false);
    expect(running.comparable).toBe(false);
  });

  it("selects the latest month by default or for an unknown month", () => {
    const e = [exp("2026-01-05", 100)];
    expect(buildTrendsView("6", months, e, [], "2026-04-03", undefined).bars[3].selected).toBe(true);
    expect(buildTrendsView("6", months, e, [], "2026-04-03", "1999-01").bars[3].selected).toBe(true);
  });

  it("labels only the current month bar 'החודש'", () => {
    const v = buildTrendsView("6", months, [exp("2026-01-05", 100)], [], "2026-04-03", undefined);
    expect(v.bars.map((b) => b.label === "החודש")).toEqual([false, false, false, true]);
    expect(v.bars[2].label).not.toBe("");
  });

  it("uses the running month when it is the only one", () => {
    const v = buildTrendsView("year", ["2026-01"], [exp("2026-01-02", 5000)], [], "2026-01-10", undefined);
    expect(v.average).toBe("₪50");
    expect(v.categories[0].sparkPoints).toBe("0,0");
  });

  it("uses the running month when finished months have no spending", () => {
    const e = [exp("2026-04-02", 123450), exp("2026-04-03", 4550)];
    const v = buildTrendsView("6", months, e, [], "2026-04-03", undefined);
    expect(v.total).toBe("₪1,280");
    expect(v.average).toBe("₪1,280");
  });

  it("does not count months before the first expense in the average", () => {
    const six = ["2026-01", "2026-02", "2026-03", "2026-04", "2026-05", "2026-06"];
    const e = [exp("2026-04-05", 130000), exp("2026-05-05", 314200), exp("2026-06-01", 100)];
    const v = buildTrendsView("6", six, e, [], "2026-06-02", undefined);
    // April and May only: (1300 + 3142) / 2, whole shekels
    expect(v.average).toBe("₪2,221");
    expect(v.averageRatio).toBeCloseTo(222100 / 314200);
  });

  it("compares with the previous period only from the first month of use", () => {
    const now = [exp("2026-03-05", 30000), exp("2026-04-05", 30000)];
    const before = [exp("2026-01-05", 10000)];
    const v = buildTrendsView("3", ["2026-02", "2026-03", "2026-04"], now, before, "2026-04-20", undefined);
    // Previous months are Nov, Dec, Jan; only Jan counts (₪100). This period: (0 + 300) / 2 = 150.
    expect(v.versus).toEqual({ text: "50% יותר מהתקופה הקודמת", up: true });
  });

  it("ignores one old expense: no comparison, average from steady months", () => {
    const six = ["2026-07", "2026-08", "2026-09", "2026-10", "2026-11", "2026-12"];
    const now = [exp("2026-11-05", 158000), exp("2026-12-05", 680000)];
    const old = [exp("2026-02-10", 12777)];
    const v = buildTrendsView("6", six, now, old, "2026-12-19", undefined);
    expect(v.versus).toBeUndefined();
    expect(v.insight).toBeUndefined();
    expect(v.average).toBe("₪1,580");
  });

  it("hides the comparison when the previous period has spending in under half its months", () => {
    const now = [exp("2026-01-05", 10000), exp("2026-02-05", 10000), exp("2026-03-05", 10000), exp("2026-04-05", 10000)];
    const before = [exp("2025-09-05", 500)];
    const v = buildTrendsView("6", ["2026-01", "2026-02", "2026-03", "2026-04"], now, before, "2026-04-20", undefined);
    expect(v.versus).toBeUndefined();
  });

  it("handles a period with no running month and no spending", () => {
    const v = buildTrendsView("3", months, [], [], "2026-09-03", undefined);
    expect(v.average).toBe("₪0");
  });

  it("handles no spending at all", () => {
    const v = buildTrendsView("3", months, [], [], "2026-04-03", undefined);
    expect(v.average).toBe("₪0");
    expect(v.categories).toEqual([]);
    expect(v.bars[0].ratio).toBe(0);
  });

  it("compares with the previous period and names the biggest change", () => {
    const now = [exp("2026-01-05", 40000), exp("2026-02-05", 40000, "רכב")];
    const before = [exp("2025-11-05", 20000), exp("2025-12-05", 20000, "רכב")];
    const v = buildTrendsView("3", ["2026-01", "2026-02"], now, before, "2026-04-03", undefined);
    // average 400 against 200: twice as much
    expect(v.versus).toEqual({ text: "100% יותר מהתקופה הקודמת", up: true });
    expect(v.insight).toBe("מכולת עלתה ב-₪100 בחודש לעומת התקופה הקודמת");
  });

  it("picks the biggest change even when it only shows in the previous period", () => {
    const now = [exp("2026-01-05", 4000), exp("2026-01-06", 100, "רכב")];
    const before = [exp("2025-11-05", 2000), exp("2025-12-05", 100000, "בית")];
    const v = buildTrendsView("3", ["2026-01", "2026-02"], now, before, "2026-04-03", undefined);
    expect(v.insight).toBe("בית ירדה ב-₪500 בחודש לעומת התקופה הקודמת");
  });

  it("says less, and says the same", () => {
    const two = ["2026-01", "2026-02"];
    const less = buildTrendsView("3", two, [exp("2026-01-05", 5000)], [exp("2025-11-05", 20000)], "2026-04-03", undefined);
    expect(less.versus).toEqual({ text: "75% פחות מהתקופה הקודמת", up: false });
    expect(less.insight).toBe("מכולת ירדה ב-₪75 בחודש לעומת התקופה הקודמת");
    const same = buildTrendsView("3", two, [exp("2026-01-05", 5000)], [exp("2025-11-05", 5000)], "2026-04-03", undefined);
    expect(same.versus).toEqual({ text: "בלי שינוי מהתקופה הקודמת", up: false });
    expect(same.insight).toBeUndefined();
  });

  it("ranks categories with a sparkline and a vs-average chip", () => {
    const expenses = [
      exp("2026-01-05", 10000),
      exp("2026-02-05", 10000),
      exp("2026-03-05", 15000), // +50% over the average of Jan and Feb
      exp("2026-01-06", 3000, "בית"),
      exp("2026-02-06", 3000, "בית"),
      exp("2026-03-06", 3100, "בית"), // within 10%
      exp("2026-03-07", 1000, "רכב"), // nothing to compare with
      exp("2026-02-07", 10000, "אוכל בחוץ"),
      exp("2026-03-08", 2000, "אוכל בחוץ"), // down 60%
      exp("2026-04-08", 9999, "מכולת"), // running month, ignored by the chip
    ];
    const v = buildTrendsView("6", months, expenses, [], "2026-04-09", undefined);
    expect(v.categories.map((c) => c.name)).toEqual(["מכולת", "אוכל בחוץ", "בית", "רכב"]);
    expect(v.categories[0].chip).toEqual({ text: "+50%", up: true, month: "מרץ" });
    expect(v.categories[1].chip).toEqual({ text: "−60%", up: false, month: "מרץ" });
    expect(v.categories[2].chip).toBeUndefined();
    expect(v.categories[3].chip).toBeUndefined();
    expect(v.categories[0].sparkPoints.split(" ")).toHaveLength(4);
  });

  it("has no chip with one finished month, a zero average, or no finished month", () => {
    const one = buildTrendsView("3", ["2026-03", "2026-04"], [exp("2026-03-01", 100)], [], "2026-04-02", undefined);
    expect(one.categories[0].chip).toBeUndefined();
    const zero = buildTrendsView("3", ["2026-02", "2026-03"], [exp("2026-03-01", 100)], [], "2026-04-02", undefined);
    expect(zero.categories[0].chip).toBeUndefined();
    const none = buildTrendsView("year", ["2026-04"], [exp("2026-04-01", 100)], [], "2026-04-02", undefined);
    expect(none.categories[0].chip).toBeUndefined();
  });
});
