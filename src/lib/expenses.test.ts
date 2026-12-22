import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  CATEGORIES,
  ERRORS,
  MAX_AMOUNT_AGOROT,
  MAX_NOTE_LENGTH,
  isTooBigAmount,
  parseExpense,
  restoreExpense,
  addExpense,
  deleteExpense,
  getExpense,
  listMonthExpenses,
  updateExpense,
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
    ["1,234.5", 123_450],
    ["1,234", 123_400],
    ["123,456.78", 12_345_678],
    [" 0.01 ", 1],
    ["1000000", 100_000_000],
    ["₪50", 5000],
    ["50₪", 5000],
    ["₪ 50", 5000],
    ["50 ₪", 5000],
    ["50 ש״ח", 5000],
    ["50ש״ח", 5000],
    ['50 ש"ח', 5000],
    ["50 שח", 5000],
    ["ש״ח 50", 5000],
    ["50 שקל", 5000],
    ["50 שקלים", 5000],
    ["50 NIS", 5000],
    ["nis 50", 5000],
    ["₪12.50", 1250],
    ["₪12,50", 1250],
    ["₪1,234.50", 123_450],
    ["1,234.50 ש״ח", 123_450],
    [".5", 50],
    [".90", 90],
    [".05", 5],
    [",5", 50],
    [",75", 75],
    ["₪.5", 50],
    [" .5 ש״ח", 50],
  ])("accepts %s", (raw, agorot) => expect(parseAmountToAgorot(raw)).toBe(agorot));

  it("tells a too-big amount apart from a bad one", () => {
    expect(isTooBigAmount("99999999999")).toBe(true);
    expect(isTooBigAmount("1000000.01")).toBe(true);
    expect(isTooBigAmount("1000000")).toBe(false);
    expect(isTooBigAmount("abc")).toBe(false);
    expect(validateExpense({ amount: "99999999999", category: "בית" })).toMatchObject({
      ok: false,
      errors: { amount: ERRORS.amountTooBig },
    });
  });

  it.each(["", "0", "0.00", "-5", "1.234", "abc", "1.", ".", ".005", "..5", ".5.5", "1e3", "1000000.01", "1,2345", ",234", "1,234.567", "₪", "ש״ח", "₪abc", "5₪0"])("rejects %j", (raw) =>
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

  it.each([
    ["2026-03-10", true],
    ["2026-03-09", true],
    ["2026-03-11", false],
    ["2027-03-05", false],
  ])("date %s allowed: %s", (date, allowed) => {
    const result = validateExpense({ amount: "10", category: "אחר", date }, NOW);
    expect(result.ok).toBe(allowed);
    if (!result.ok) expect(result.errors).toEqual({ date: ERRORS.dateFuture });
  });

  it("uses the Israel date: just after midnight there is already tomorrow", () => {
    const late = new Date("2026-03-10T22:30:00Z"); // 00:30 on the 11th in Israel
    expect(validateExpense({ amount: "10", category: "אחר", date: "2026-03-11" }, late).ok).toBe(true);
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

  it("saves under a given id, so an undo of the old delete is refused", async () => {
    const db = createMemoryDb();
    const old = (await addExpense(db, "a@example.com", { amount: "33.5", category: "בית", note: "מתנה" }, NOW)) as { ok: true; expense: Expense };
    const gone = (await deleteExpense(db, old.expense.id))!;
    const again = await addExpense(db, "b@example.com", { amount: "35", category: "בית", note: "מתנה" }, NOW, "manual", gone.id);
    expect(again).toMatchObject({ ok: true, expense: { id: gone.id, amount: 3500 } });
    expect(await restoreExpense(db, gone)).toBe(false);
    const all = await db.repo<Expense>("expenses").list();
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ id: gone.id, amount: 3500, paidBy: "b@example.com" });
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

describe("month, edit and delete", () => {
  it("lists one month only", async () => {
    const db = createMemoryDb();
    for (const date of ["2026-02-28", "2026-03-01", "2026-03-31", "2026-04-01"])
      await addExpense(db, "a@x.com", { amount: "1", category: "בית", date }, new Date("2026-05-01T12:00:00Z"));
    const list = await listMonthExpenses(db, "2026-03");
    expect(list.map((e) => e.date).sort()).toEqual(["2026-03-01", "2026-03-31"]);
  });

  it("updates and keeps who paid", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    const res = await updateExpense(db, added.expense.id, { amount: "9.5", category: "רכב", note: "דלק" }, NOW);
    expect(res).toMatchObject({ ok: true, expense: { amount: 950, paidBy: "a@x.com" } });
    expect(await getExpense(db, added.expense.id)).toMatchObject({
      amount: 950,
      category: "רכב",
      note: "דלק",
      paidBy: "a@x.com",
      createdAt: NOW.toISOString(),
    });
  });

  it.each([
    ["only the note changed", { amount: "100", category: "בית", note: "גז בישול", date: "2026-03-01" }, 18000, "גז בישול"],
    ["only the amount changed", { amount: "250", category: "בית", note: "גז", date: "2026-03-01" }, 25000, "גז"],
    ["nothing changed", { amount: "100", category: "בית", note: "גז", date: "2026-03-01" }, 18000, "גז"],
  ])("keeps what the other person changed meanwhile: %s", async (_n, input, amount, note) => {
    const db = createMemoryDb();
    const loaded = { amount: "100", category: "בית", note: "גז", date: "2026-03-01" };
    const added = await addExpense(db, "a@x.com", loaded, NOW);
    if (!added.ok) throw new Error("setup");
    await updateExpense(db, added.expense.id, { ...loaded, amount: "180" }, NOW);
    await updateExpense(db, added.expense.id, input, NOW, "", "", loaded);
    expect(await getExpense(db, added.expense.id)).toMatchObject({ amount, note });
  });

  it("keeps the other person's category and date too; a field missing from loaded counts as touched", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1.5", category: "רכב", note: "x", date: "2026-03-02" }, NOW);
    if (!added.ok) throw new Error("setup");
    const loaded = { amount: "1.5", category: "בית", date: "2026-03-01" };
    await updateExpense(db, added.expense.id, { amount: "1.5", category: "בית", note: "y", date: "2026-03-01" }, NOW, "", "", loaded);
    expect(await getExpense(db, added.expense.id)).toMatchObject({ amount: 150, category: "רכב", note: "y", date: "2026-03-02" });
  });

  it("rejects bad edits and unknown ids", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    expect(await updateExpense(db, added.expense.id, { amount: "x", category: "בית" })).toMatchObject({
      ok: false,
      errors: { amount: ERRORS.amount },
    });
    expect((await getExpense(db, added.expense.id))?.amount).toBe(100);
    expect(await updateExpense(db, "nope", { amount: "1", category: "בית" })).toEqual({ ok: false, notFound: true });
  });

  it("uses the current time by default when editing", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" });
    if (!added.ok) throw new Error("setup");
    expect(await updateExpense(db, added.expense.id, { amount: "2", category: "בית" })).toMatchObject({ ok: true });
  });

  it("changes who paid only when asked", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    const input = { amount: "1", category: "בית" };
    await updateExpense(db, added.expense.id, input, NOW, "a@x.com", "");
    expect((await getExpense(db, added.expense.id))?.paidBy).toBe("a@x.com");
    const res = await updateExpense(db, added.expense.id, input, NOW, "a@x.com", "b@x.com");
    expect(res).toMatchObject({ ok: true, expense: { paidBy: "b@x.com" } });
    expect((await getExpense(db, added.expense.id))?.paidBy).toBe("b@x.com");
  });

  it("deletes and returns what was deleted", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "1", category: "בית" }, NOW);
    if (!added.ok) throw new Error("setup");
    expect(await deleteExpense(db, added.expense.id)).toEqual(added.expense);
    expect(await getExpense(db, added.expense.id)).toBeUndefined();
    expect(await deleteExpense(db, added.expense.id)).toBeUndefined();
  });
});

describe("parseExpense / restoreExpense", () => {
  const good: Expense = {
    id: "e1",
    amount: 2500,
    category: "אוכל בחוץ",
    note: "פלאפל",
    date: "2026-03-01",
    paidBy: "b@x.com",
    createdAt: NOW.toISOString(),
    source: "riseup",
  };

  it("accepts a full expense, with or without source", () => {
    expect(parseExpense(good)).toEqual(good);
    const plain: Partial<Expense> = { ...good };
    delete plain.source;
    expect(parseExpense({ ...plain, extra: 1 })).toEqual(plain);
  });

  it("rejects anything off", () => {
    const bad: unknown[] = [
      null,
      "x",
      { ...good, id: "" },
      { ...good, id: "a/b" },
      { ...good, id: 5 },
      { ...good, amount: 0 },
      { ...good, amount: 1.5 },
      { ...good, amount: "5" },
      { ...good, amount: MAX_AMOUNT_AGOROT + 1 },
      { ...good, category: "nope" },
      { ...good, category: 3 },
      { ...good, note: "x".repeat(MAX_NOTE_LENGTH + 1) },
      { ...good, note: 1 },
      { ...good, date: "2026-02-30" },
      { ...good, date: 1 },
      { ...good, paidBy: "" },
      { ...good, paidBy: 1 },
      { ...good, createdAt: 1 },
      { ...good, source: "bank" },
    ];
    for (const b of bad) expect(parseExpense(b)).toBeUndefined();
  });

  it("puts a deleted expense back with the same id and data, once", async () => {
    const db = createMemoryDb();
    expect(await restoreExpense(db, good, "a@x.com", NOW)).toBe(true);
    expect(await getExpense(db, "e1")).toEqual(good);
    expect(await restoreExpense(db, good, "a@x.com")).toBe(false);
    expect(await restoreExpense(db, { ...good, id: "e2", amount: -1 })).toBe(false);
    expect(await getExpense(db, "e2")).toBeUndefined();
  });
});
