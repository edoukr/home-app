import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import type { Expense } from "@/lib/expenses";
import { addItem } from "@/lib/inventory";
import { dateLine, lastExpenseText, loadHomeInfo, missingItemsText, monthTotalText, openTodosText } from "./home-info";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const e = (id: string, o: Partial<Expense> = {}): Expense => ({
  id,
  amount: 4590,
  category: "מכולת",
  note: "חלב",
  date: "2026-12-03",
  paidBy: "a@x.com",
  createdAt: "2026-12-03T08:00:00.000Z",
  ...o,
});

describe("dateLine", () => {
  it("uses Jerusalem time", () => {
    expect(dateLine(new Date("2026-12-03T10:00:00Z"))).toBe("יום חמישי, 3 בדצמבר");
    expect(dateLine(new Date("2026-12-03T22:30:00Z"))).toBe("יום שישי, 4 בדצמבר");
  });
});

describe("openTodosText", () => {
  it("handles 0, 1 and many", () => {
    expect(openTodosText(0)).toBe("אין משימות פתוחות");
    expect(openTodosText(1)).toBe("משימה פתוחה אחת");
    expect(openTodosText(3)).toBe("3 משימות פתוחות");
  });
});

describe("monthTotalText", () => {
  it("sums and formats", () => {
    expect(monthTotalText([])).toBe("₪0 החודש");
    expect(monthTotalText([e("1"), e("2", { amount: 10000 })])).toBe("₪145.90 החודש");
  });
  it("says over budget only when over the total budget", () => {
    expect(monthTotalText([e("1")], { מכולת: 5000 })).toBe("₪45.90 החודש\nנשאר ₪4.10 מהתקציב");
    expect(monthTotalText([e("1")], { מכולת: 4000 })).toBe("₪45.90 החודש\nחריגה של ₪5.90");
  });
  it("ignores spending in categories without a budget", () => {
    expect(monthTotalText([e("1", { category: "בית", amount: 50000 })], { מכולת: 10000 })).toBe("₪500 החודש\nנשאר ₪100 מהתקציב");
  });
});

describe("missingItemsText", () => {
  it("lists up to two names and counts the rest", () => {
    expect(missingItemsText([])).toBe("הכול במלאי");
    expect(missingItemsText([{ name: "חלב" }])).toBe("חסר: חלב");
    expect(missingItemsText([{ name: "חלב" }, { name: "יוגורט" }])).toBe("חסר: חלב, יוגורט");
    expect(missingItemsText([{ name: "חלב" }, { name: "יוגורט" }, { name: "ביצים" }])).toBe("חסר: חלב, יוגורט +1");
  });
});

describe("lastExpenseText", () => {
  it("is undefined with no expenses", () => {
    expect(lastExpenseText([], {}, "2026-12-03")).toBeUndefined();
  });
  it("picks the newest by date, then creation time, then id", () => {
    const list = [
      e("1", { date: "2026-12-01", note: "old" }),
      e("2", { note: "early" }),
      e("3", { note: "late", createdAt: "2026-12-03T09:00:00.000Z" }),
    ];
    expect(lastExpenseText(list, {}, "2026-12-03")).toBe("אחרונה: מכולת ₪45.90 · late · היום");
    expect(lastExpenseText([e("a"), e("b")], {}, "2026-12-03")).toContain("חלב");
  });
  it("falls back to who paid when there is no note", () => {
    expect(lastExpenseText([e("1", { note: "" })], { "a@x.com": "דנה" }, "2026-12-04")).toBe(
      "אחרונה: מכולת ₪45.90 · דנה · אתמול",
    );
    expect(lastExpenseText([e("1", { note: "" })], {}, "2026-12-04")).toContain("· a ·");
  });
});

describe("loadHomeInfo", () => {
  const now = new Date("2026-12-04T08:00:00Z");

  it("is empty on a new database", async () => {
    const info = await loadHomeInfo(getDb(), now);
    expect(info).toEqual({
      date: "יום שישי, 4 בדצמבר",
      rooms: {
        expenses: "₪0 החודש",
        inventory: "הכול במלאי",
        projects: "אין פרויקט פעיל",
        "smart-home": "",
      },
      lastExpense: undefined,
    });
  });

  it("counts this month and open todos", async () => {
    const db = getDb();
    const x1: Omit<Expense, "id"> = { ...e("x"), id: undefined } as never;
    await db.repo<Expense>("expenses").create(x1);
    await db.repo<Expense>("expenses").create({ ...x1, amount: 1000, note: "" });
    await db.repo("todos").create({ section: "smart-home", text: "x", done: true, createdAt: 2 });
    await db.repo("projects").create({ name: "מדף", status: "בעבודה", note: "", createdAt: "x" });
    await db.repo("projects").create({ name: "סלון", status: "רעיון", note: "", createdAt: "x" });
    await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "0" });
    await addItem(db, { name: "אורז", place: "מזווה", category: "אחר", amount: "5" });
    await db.repo("todos").create({ section: "smart-home", text: "c", done: false, createdAt: 3 });
    await db.repo("todos").create({ section: "smart-home", text: "d", done: false, createdAt: 4 });
    await db.repo("users").set("a@x.com", { name: "דנה כהן" });
    const info = await loadHomeInfo(db, now);
    expect(info.rooms).toMatchObject({
      expenses: "₪55.90 החודש",
      inventory: "חסר: חלב",
      projects: "פרויקט אחד בעבודה",
      "smart-home": "2 משימות פתוחות",
    });
    expect(info.lastExpense).toMatch(/^אחרונה: מכולת ₪/);
  });

  it("shows the next task of an active project", async () => {
    const db = getDb();
    const p = await db.repo("projects").create({ name: "מדף", status: "בעבודה", note: "", createdAt: "x" });
    await db.repo("project-items").create({ projectId: p.id, kind: "task", text: "לקדוח", price: null, done: false, createdAt: "1" });
    expect((await loadHomeInfo(db, now)).rooms.projects).toBe("הבא: לקדוח · מדף");
  });

  it("shows the next task of an active project", async () => {
    const db = getDb();
    const p = await db.repo("projects").create({ name: "מדף", status: "בעבודה", note: "", createdAt: "x" });
    await db.repo("project-items").create({ projectId: p.id, kind: "task", text: "לקדוח", price: null, done: false, createdAt: "1" });
    expect((await loadHomeInfo(db, now)).rooms.projects).toBe("הבא: לקדוח · מדף");
  });

  it("says over budget on the expenses room", async () => {
    const db = getDb();
    await db.repo("expenses").create({ ...e("x"), id: undefined } as never);
    await db.repo("budgets").set("household", { מכולת: 1000 });
    expect((await loadHomeInfo(db, now)).rooms.expenses).toBe("₪45.90 החודש\nחריגה של ₪35.90");
  });

  it("shows the last expense from an earlier month", async () => {
    const db = getDb();
    const old: Omit<Expense, "id"> = { ...e("x", { date: "2026-11-20" }), id: undefined } as never;
    await db.repo<Expense>("expenses").create(old);
    const info = await loadHomeInfo(db, now);
    expect(info.rooms.expenses).toBe("₪0 החודש");
    expect(info.lastExpense).toContain("20 בנובמבר");
  });
});
