import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import type { Expense } from "@/lib/expenses";
import { addItem } from "@/lib/inventory";
import { addProject, addProjectItem } from "@/lib/projects";
import { houseWithin, lastExpenseParts, lastExpenseText, loadHomeInfo, missingItemsText, monthTotalText } from "./home-info";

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
    expect(missingItemsText([], 0)).toBe("להוסיף מה יש במטבח");
    expect(missingItemsText([{ name: "חלב" }], 0)).toBe("חסר: חלב");
    expect(missingItemsText([{ name: "חלב" }])).toBe("חסר: חלב");
    expect(missingItemsText([{ name: "חלב" }, { name: "יוגורט" }])).toBe("חסר: חלב, יוגורט");
    expect(missingItemsText([{ name: "חלב" }, { name: "יוגורט" }, { name: "ביצים" }])).toBe("חסר: חלב, יוגורט ועוד 1");
  });
});

describe("lastExpenseText", () => {
  it("is undefined with no expenses", () => {
    expect(lastExpenseText([],"2026-12-03")).toBeUndefined();
  });
  it("picks the newest by date, then creation time, then id", () => {
    const list = [
      e("1", { date: "2026-12-01", note: "old" }),
      e("2", { note: "early" }),
      e("3", { note: "late", createdAt: "2026-12-03T09:00:00.000Z" }),
    ];
    expect(lastExpenseText(list, "2026-12-03")).toBe("אחרונה: late ₪45.90 · מכולת · היום");
    expect(lastExpenseText([e("a"), e("b")], "2026-12-03")).toContain("חלב");
  });
  it("shows category and day, never who paid, when there is no note (#957)", () => {
    expect(lastExpenseText([e("1", { note: "" })], "2026-12-04")).toBe("אחרונה: מכולת ₪45.90 · אתמול");
    expect(lastExpenseText([e("1", { note: "", paidBy: "dana@x.com" })], "2026-12-03")).toBe(
      "אחרונה: מכולת ₪45.90 · היום",
    );
  });
});

describe("lastExpenseParts", () => {
  it.each(["edge comma", "חלב וביצים 🥚 milk", "טיפול 30,000", "Netflix", "שופרסל", "קפה 3"])(
    "keeps the note %j whole and apart from the amount",
    (note) => {
      expect(lastExpenseParts([e("1", { note })], "2026-12-03")).toEqual({
        name: note,
        amount: "₪45.90",
        category: "מכולת",
        day: "היום",
      });
    },
  );
  it("has no category part when the category is the name", () => {
    expect(lastExpenseParts([e("1", { note: "" })], "2026-12-03")).toEqual({
      name: "מכולת",
      amount: "₪45.90",
      day: "היום",
    });
    expect(lastExpenseParts([], "2026-12-03")).toBeUndefined();
  });
});

describe("loadHomeInfo", () => {
  const now = new Date("2026-12-04T08:00:00Z");
  const serviceLine = expect.stringMatching(/^(הכול נקי להיום|שבת|אין מטלות|)$/);

  it("is empty on a new database", async () => {
    const info = await loadHomeInfo(getDb(), now);
    expect(info).toEqual({
      rooms: {
        work: "₪0 החודש",
        kitchen: "להוסיף מה יש במטבח",
        service: serviceLine,
      },
      lastExpense: undefined,
    });
  });

  it("counts this month and open todos", async () => {
    const db = getDb();
    const x1: Omit<Expense, "id"> = { ...e("x"), id: undefined } as never;
    await db.repo<Expense>("expenses").create(x1);
    await db.repo<Expense>("expenses").create({ ...x1, amount: 1000, note: "" });
    await db.repo("projects").create({ name: "מדף", status: "בעבודה", note: "", createdAt: "x" });
    await db.repo("projects").create({ name: "סלון", status: "רעיון", note: "", createdAt: "x" });
    await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "0" });
    await addItem(db, { name: "אורז", place: "מזווה", category: "אחר", amount: "5" });
    await db.repo("users").set("a@x.com", { name: "דנה כהן" });
    const info = await loadHomeInfo(db, now);
    expect(info.rooms).toMatchObject({
      work: "₪55.90 החודש",
      kitchen: "חסר: חלב",
      service: serviceLine,
    });
    // Two expenses share the same time here, so either can be "last"; lastExpenseText's own tests check the exact text.
    expect(info.lastExpense).toMatch(/^אחרונה: \S.* ₪[\d.,]+ (· .+ )?· אתמול$/);
  });

  it("the kitchen line names what is on the shopping list, one-offs too (#333)", async () => {
    const db = getDb();
    await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "0" });
    await db.repo("shopping-oneoffs").create({ name: "נורות", checked: false, addedBy: "", createdAt: "x" });
    await db.repo("shopping-oneoffs").create({ name: "מתנה", checked: false, addedBy: "", createdAt: "x" });
    expect((await loadHomeInfo(db, now)).rooms.kitchen).toBe("חסר: חלב, מתנה ועוד 1");
  });

  it("project to-buy items are not missing in the kitchen (#904)", async () => {
    const db = getDb();
    await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "0" });
    const proj = await addProject(db, { name: "שיפוץ חדר רחצה", status: "בעבודה" });
    if (!proj.ok) throw new Error("project");
    await addProjectItem(db, proj.project.id, "buy", { text: "ארון כיור 80" });
    await addProjectItem(db, proj.project.id, "buy", { text: "אריחים 60x60" });
    expect((await loadHomeInfo(db, now)).rooms.kitchen).toBe("חסר: חלב");
  });

  it("carries the next meal for the kitchen tile (#373)", async () => {
    const db = getDb();
    const meal = await db.repo("meals").create({
      name: "ארוחת שישי",
      date: "2026-12-05",
      time: "20:00",
      guests: 4,
      dishes: [],
      overrides: {},
      createdAt: "x",
    });
    expect((await loadHomeInfo(db, now)).meal).toEqual({ text: "ארוחת שישי · מחר · אין מנות", href: `/meals/${meal.id}` });
  });

  it("counts devices on in the smart-home line", async () => {
    const view = { rooms: [{ lights: [{ on: true }, { on: false }], acs: [{ on: true }] }] };
    const house = async () => ({ ok: true as const, view: view as never });
    expect((await loadHomeInfo(getDb(), now, house)).rooms["smart-home"]).toBe("2 מכשירים פועלים");
    const off = { rooms: [{ lights: [{ on: false }], acs: [] }] };
    expect((await loadHomeInfo(getDb(), now, async () => ({ ok: true, view: off as never }))).rooms["smart-home"]).toBe("הכול כבוי");
  });

  it("has no smart-home line when Home Assistant is unreachable or throws", async () => {
    const down = await loadHomeInfo(getDb(), now, async () => ({ ok: false, reason: "down" }));
    expect(down.rooms).not.toHaveProperty("smart-home");
    const boom = await loadHomeInfo(getDb(), now, async () => {
      throw new Error("network");
    });
    expect(boom.rooms).not.toHaveProperty("smart-home");
  });

  it("says over budget on the expenses room", async () => {
    const db = getDb();
    await db.repo("expenses").create({ ...e("x"), id: undefined } as never);
    await db.repo("budgets").set("household", { מכולת: 1000 });
    expect((await loadHomeInfo(db, now)).rooms.work).toBe("₪45.90 החודש\nחריגה של ₪35.90");
  });

  it("shows the last expense from an earlier month", async () => {
    const db = getDb();
    const old: Omit<Expense, "id"> = { ...e("x", { date: "2026-11-20" }), id: undefined } as never;
    await db.repo<Expense>("expenses").create(old);
    const info = await loadHomeInfo(db, now);
    expect(info.rooms.work).toBe("₪0 החודש");
    expect(info.lastExpense).toContain("20 בנובמבר");
  });
});

describe("houseWithin", () => {
  it("gives up on a slow Home Assistant after the wait", async () => {
    const slow = () => new Promise<never>(() => {});
    expect(await houseWithin(slow, 10)).toEqual({ ok: false, reason: "down" });
  });
  it("returns a quick answer and turns errors into down", async () => {
    const ok = { ok: true, view: {} } as never;
    expect(await houseWithin(async () => ok, 1000)).toBe(ok);
    const boom = async (): Promise<never> => {
      throw new Error("x");
    };
    expect(await houseWithin(boom, 1000)).toEqual({ ok: false, reason: "down" });
  });
});
