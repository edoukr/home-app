import { beforeEach, describe, expect, it } from "vitest";
import { billKindOf, billsView, buildBills, changeText, loadBills, overdueBills } from "./bills";
import { createMemoryDb } from "./db/memory";
import type { Expense } from "./expenses";

const bill = (id: string, note: string, date: string, amount: number, category: Expense["category"] = "חשבונות"): Expense => ({
  id,
  amount,
  category,
  note,
  date,
  paidBy: "a@x.com",
  createdAt: "",
});

describe("billKindOf", () => {
  it.each([
    ["חשמל", "electric"],
    ["חברת החשמל", "electric"],
    ["חשבון החשמל", "electric"],
    ["Electric bill", "electric"],
    ["IEC", "electric"],
    ["מים", "water"],
    ["תאגיד מים", "water"],
    ["חשבון מים - דצמבר", "water"],
    ["למים", "water"],
    ["ארנונה", "arnona"],
    ["Arnona 2026", "arnona"],
    ["עיריית תל אביב", "arnona"],
    ["ועד בית", "building"],
    ["ועד", "building"],
    ["גז", "gas"],
    ["Gas", "gas"],
    ["אמישראגז", "gas"],
    ["אינטרנט", "internet"],
    ["Internet", "internet"],
    ["בזק", "internet"],
    ["  חשמל!! ", "electric"],
  ])("%s -> %s", (note, id) => {
    expect(billKindOf(note)?.id).toBe(id);
  });

  it.each(["", "מימון", "גזר", "גזוז", "ארוחה", "מכולת", "שופרסל"])("%j is not a bill", (note) => {
    expect(billKindOf(note)).toBeUndefined();
  });
});

describe("buildBills", () => {
  const today = "2026-12-10";

  it("a paid bill with last month for comparison", () => {
    const rows = buildBills([bill("1", "חשמל", "2026-11-08", 38000), bill("2", "חשמל", "2026-12-05", 42000)], today);
    expect(rows).toEqual([
      {
        id: "electric",
        name: "חשמל",
        status: "paid",
        amount: 42000,
        lastAmount: 38000,
        lastMonth: "2026-11",
        usualDay: 5,
        dueMonth: "2026-12",
        expenseIds: ["2"],
      },
    ]);
  });

  it("sums two bills of the same kind in one month", () => {
    const rows = buildBills([bill("1", "מים", "2026-12-01", 10000), bill("2", "מים", "2026-12-03", 5000)], today);
    expect(rows[0]).toMatchObject({ amount: 15000, lastAmount: null, expenseIds: ["1", "2"] });
  });

  it("a monthly bill that did not come is missing", () => {
    const rows = buildBills([bill("1", "גז", "2026-10-12", 9000), bill("2", "גז", "2026-11-12", 9500)], today);
    expect(rows[0]).toMatchObject({ status: "missing", amount: null, lastAmount: 9500, usualDay: 12, dueMonth: "2026-12" });
  });

  it("a bill every other month is not missing in the off month", () => {
    const rows = buildBills([bill("1", "ארנונה", "2026-09-10", 50000), bill("2", "ארנונה", "2026-11-10", 52000)], today);
    expect(rows[0]).toMatchObject({ status: "later", dueMonth: null, lastMonth: "2026-11" });
  });

  it("a bill every other month is missing when its month comes", () => {
    const rows = buildBills([bill("1", "ארנונה", "2026-08-10", 50000), bill("2", "ארנונה", "2026-10-10", 52000)], today);
    expect(rows[0]).toMatchObject({ status: "missing", dueMonth: "2026-12" });
  });

  it("a bill that is a month late keeps its older due month", () => {
    const rows = buildBills([bill("1", "אינטרנט", "2026-09-20", 10000)], today);
    expect(rows[0]).toMatchObject({ status: "missing", dueMonth: "2026-10" });
  });

  it("the first bill ever has nothing to compare", () => {
    const rows = buildBills([bill("1", "ועד בית", "2026-12-02", 20000)], today);
    expect(rows[0]).toMatchObject({ status: "paid", lastAmount: null, lastMonth: null, usualDay: 2 });
  });

  it("ignores other categories, unknown names and future months", () => {
    const rows = buildBills(
      [bill("1", "חשמל", "2026-11-08", 100, "בית"), bill("2", "ביטוח", "2026-11-08", 100), bill("3", "חשמל", "2027-01-08", 100)],
      today,
    );
    expect(rows).toEqual([]);
  });

  it("usual day uses the last 3 months only", () => {
    const rows = buildBills(
      [bill("1", "גז", "2026-05-28", 1), bill("2", "גז", "2026-10-10", 1), bill("3", "גז", "2026-11-12", 1), bill("4", "גז", "2026-12-02", 1)],
      today,
    );
    expect(rows[0].usualDay).toBe(10);
  });

  it("orders missing first, then paid, then not due", () => {
    const rows = buildBills(
      [
        bill("1", "חשמל", "2026-12-05", 1),
        bill("2", "גז", "2026-11-05", 1),
        bill("3", "ארנונה", "2026-09-10", 1),
        bill("4", "ארנונה", "2026-11-10", 1),
      ],
      today,
    );
    expect(rows.map((r) => r.status)).toEqual(["missing", "paid", "later"]);
  });
});

describe("overdueBills", () => {
  const rows = buildBills([bill("1", "גז", "2026-11-12", 9000), bill("2", "אינטרנט", "2026-09-20", 100)], "2026-12-10");

  it("not yet before the usual day, but a bill from an older month always", () => {
    expect(overdueBills(rows, "2026-12-10").map((r) => r.id)).toEqual(["internet"]);
  });
  it("after the usual day", () => {
    expect(overdueBills(rows, "2026-12-13").map((r) => r.id)).toEqual(["gas", "internet"]);
  });
  it("on the usual day itself it is still early", () => {
    expect(overdueBills(rows, "2026-12-12").map((r) => r.id)).toEqual(["internet"]);
  });
});

describe("changeText", () => {
  it.each([
    [42000, 38000, "+₪40 (+11%)"],
    [38000, 42000, "-₪40 (-10%)"],
    [38050, 38000, "+₪0.50 (+0%)"],
    [38000, 38000, "ללא שינוי"],
    [null, 38000, ""],
    [38000, null, ""],
  ])("%s vs %s", (amount, last, text) => {
    expect(changeText(amount, last)).toBe(text);
  });
});

describe("billsView", () => {
  it("shows amounts, the comparison and what is missing", () => {
    const rows = buildBills(
      [
        bill("1", "חשמל", "2026-11-08", 38000),
        bill("2", "חשמל", "2026-12-05", 42000),
        bill("3", "גז", "2026-11-12", 9500),
        bill("4", "ארנונה", "2026-09-10", 50000),
        bill("5", "ארנונה", "2026-11-10", 52000),
        bill("6", "מים", "2026-10-03", 8000),
      ],
      "2026-12-10",
    );
    const view = billsView(rows, "2026-12-10");
    expect(view.title).toBe("חשבונות דצמבר");
    expect(view.summary).toBe("הגיעו 1 מתוך 3, חסרים 2");
    expect(view.rows.map((r) => [r.name, r.amount, r.last, r.change, r.usual, r.expenseId])).toEqual([
      ["מים", "עוד לא הגיע", "אוקטובר ₪80", "", "בדרך כלל ב-3 לחודש", ""],
      ["גז", "עוד לא הגיע", "חודש שעבר ₪95", "", "בדרך כלל ב-12 לחודש", ""],
      ["חשמל", "₪420", "חודש שעבר ₪380", "+₪40 (+11%)", "בדרך כלל ב-5 לחודש", "2"],
      ["ארנונה", "לא החודש", "חודש שעבר ₪520", "", "", ""],
    ]);
  });

  it("says when everything came, and when there is nothing", () => {
    expect(billsView(buildBills([bill("1", "גז", "2026-12-02", 100)], "2026-12-10"), "2026-12-10").summary).toBe("כל החשבונות הגיעו (1)");
    expect(billsView([], "2026-12-10").summary).toBe("");
  });
});

describe("loadBills", () => {
  let db: ReturnType<typeof createMemoryDb>;
  beforeEach(() => {
    db = createMemoryDb();
  });
  it("reads the last months from the database", async () => {
    await db.repo<Expense>("expenses").set("e1", { amount: 100, category: "חשבונות", note: "גז", date: "2026-11-12", paidBy: "a", createdAt: "" });
    await db.repo<Expense>("expenses").set("e2", { amount: 100, category: "חשבונות", note: "גז", date: "2025-01-12", paidBy: "a", createdAt: "" });
    const rows = await loadBills(db, "2026-12-10");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "gas", status: "missing", lastMonth: "2026-11" });
  });
});
