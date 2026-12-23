import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addProject,
  addProjectCost,
  budgetPercent,
  buildTimeline,
  costTotal,
  deleteProject,
  purgeDeletedProjects,
  deleteProjectCost,
  ERRORS,
  getProject,
  listProjectCosts,
  mergeStageDates,
  moneyLine,
  moneyParts,
  overBudget,
  parseDisplayDate,
  pastText,
  updateProject,
  updateProjectCost,
  validateCost,
  validateProject,
} from "./projects";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const now = new Date("2026-12-04T10:00:00Z");

describe("parseDisplayDate", () => {
  it("reads DD/MM/YYYY and friends", () => {
    expect(parseDisplayDate("03/12/2026")).toBe("2026-12-03");
    expect(parseDisplayDate("3.2.2026")).toBe("2026-02-03");
    expect(parseDisplayDate(" 3-2-2026 ")).toBe("2026-02-03");
  });
  it.each([
    ["01122026", "2026-12-01"],
    ["011226", "2026-12-01"],
    ["1/12/26", "2026-12-01"],
    ["1.12.26", "2026-12-01"],
    ["1-2-26", "2026-02-01"],
    ["1 12 2026", "2026-12-01"],
    ["1,12,2026", "2026-12-01"],
    ["29/02/2028", "2028-02-29"],
  ])("reads %s", (raw, iso) => {
    expect(parseDisplayDate(raw)).toBe(iso);
  });
  it.each(["1122026", "0112202", "31022026", "3112", "", "1/12", "1/12/2", "01/12/20266"])(
    "rejects %s",
    (raw) => {
      expect(parseDisplayDate(raw)).toBeUndefined();
    },
  );
  it("rejects junk and impossible dates", () => {
    expect(parseDisplayDate("2026-12-03")).toBeUndefined();
    expect(parseDisplayDate("31/02/2026")).toBeUndefined();
    expect(parseDisplayDate("abc")).toBeUndefined();
  });
});

describe("validateProject budget and dates", () => {
  const base = { name: "מדף", status: "רעיון" };
  it("defaults to no budget and no dates", () => {
    expect(validateProject(base)).toEqual({
      ok: true,
      value: { name: "מדף", status: "רעיון", note: "", budget: null, stageDates: {} },
    });
  });
  it("parses a budget and dates", () => {
    const r = validateProject({ ...base, budget: "1,000".replace(",", ""), dates: { רעיון: "01/12/2026", בעבודה: "" } });
    expect(r).toMatchObject({ ok: true, value: { budget: 100000, stageDates: { רעיון: "2026-12-01" } } });
  });
  it("reports a bad budget and a bad date", () => {
    expect(validateProject({ ...base, budget: "abc", dates: { הושלם: "99/99/2026" } })).toEqual({
      ok: false,
      errors: { budget: ERRORS.budget, dates: ERRORS.dates, date2: ERRORS.dates },
    });
  });
});

describe("validateCost", () => {
  it("accepts text and amount", () => {
    expect(validateCost({ text: " צבע ", amount: "120.5" })).toEqual({ ok: true, value: { text: "צבע", amount: 12050 } });
  });
  it("rejects empty text, long text and bad amounts", () => {
    expect(validateCost({})).toEqual({ ok: false, errors: { text: ERRORS.costText, amount: ERRORS.costAmount } });
    expect(validateCost({ text: "x".repeat(201), amount: "5" })).toEqual({ ok: false, errors: { text: ERRORS.costText } });
  });
});

describe("timeline", () => {
  it("splits the stages around the current one", () => {
    const t = buildTimeline({ status: "בעבודה", stageDates: { רעיון: "2026-12-01" } });
    expect(t.past).toEqual([{ stage: "רעיון", date: "2026-12-01" }]);
    expect(t.current).toEqual({ stage: "בעבודה", date: undefined });
    expect(t.future).toEqual([{ stage: "הושלם", date: undefined }]);
    expect(buildTimeline({ status: "הושלם", stageDates: {} }).past).toHaveLength(0);
    expect(buildTimeline({ status: "הושלם", stageDates: { בעבודה: "2026-12-18" } }).past).toEqual([{ stage: "בעבודה", date: "2026-12-18" }]);
    // Created straight into בעבודה: no made-up רעיון step.
    expect(buildTimeline({ status: "בעבודה", stageDates: { בעבודה: "2026-12-18" } }).past).toEqual([]);
    expect(buildTimeline({ status: "רעיון", stageDates: {} }).past).toHaveLength(0);
  });
  it("folds past stages into one text", () => {
    expect(pastText([{ stage: "רעיון", date: "2026-12-01" }, { stage: "בעבודה", date: undefined }])).toBe("רעיון 01/12/2026 · בעבודה");
  });
  it("merges dates: typed wins, new stage gets today, same stage keeps its date", () => {
    expect(mergeStageDates(undefined, { status: "רעיון", stageDates: {} }, "2026-12-04")).toEqual({ רעיון: "2026-12-04" });
    expect(mergeStageDates(undefined, { status: "רעיון", stageDates: { רעיון: "2026-12-01" } }, "2026-12-04")).toEqual({ רעיון: "2026-12-01" });
    const prev = { status: "רעיון" as const, stageDates: { רעיון: "2026-12-01" } };
    expect(mergeStageDates(prev, { status: "רעיון", stageDates: {} }, "2026-12-04")).toEqual({ רעיון: "2026-12-01" });
    expect(mergeStageDates(prev, { status: "בעבודה", stageDates: { רעיון: "2026-12-01" } }, "2026-12-04")).toEqual({
      רעיון: "2026-12-01",
      בעבודה: "2026-12-04",
    });
    expect(mergeStageDates({ status: "רעיון", stageDates: {} }, { status: "רעיון", stageDates: {} }, "2026-12-04")).toEqual({ רעיון: "2026-12-04" });
  });
});

describe("money line", () => {
  it.each([
    // budget, spent, toBuy, short, expected
    [100000, 30000, 12000, false, "שולם ₪300 מתוך ₪1,000 · עוד ₪120 לקנות"],
    [100000, 30000, 12000, true, "₪300 / ₪1,000 · עוד ₪120"],
    [100000, 30000, null, false, "שולם ₪300 מתוך ₪1,000"],
    [100000, 30000, null, true, "₪300 / ₪1,000"],
    [100000, 0, null, false, "שולם ₪0 מתוך ₪1,000"],
    [500000, 614040, 133990, false, "שולם ₪6,140.40 מתוך ₪5,000 · עוד ₪1,339.90 לקנות"],
    [null, 30050, 12000, false, "שולם ₪300.50 · עוד ₪120 לקנות"],
    [null, 30050, 12000, true, "₪300.50 · עוד ₪120"],
    [null, 30050, null, false, "שולם ₪300.50"],
    [null, 30050, null, true, "₪300.50"],
    [null, 0, 12000, false, "עוד ₪120 לקנות"],
    [null, 0, 12000, true, "עוד ₪120"],
    [null, 0, 0, false, "עוד ₪0 לקנות"],
    [null, 0, null, false, ""],
  ] as const)("budget %s, spent %s, to buy %s, short %s -> %s", (budget, spent, toBuy, short, text) => {
    expect(moneyLine(budget, spent, toBuy, short)).toBe(text);
    expect(moneyParts(budget, spent, toBuy, short).join(" · ")).toBe(text);
  });
  it("totals costs", () => {
    expect(costTotal([{ amount: 100 }, { amount: 250 }])).toBe(350);
  });
  it("knows when it is over and how full the bar is", () => {
    expect(overBudget(100, 101)).toBe(true);
    expect(overBudget(100, 100)).toBe(false);
    expect(overBudget(null, 100)).toBe(false);
    expect(budgetPercent(null, 5)).toBe(0);
    expect(budgetPercent(200, 50)).toBe(25);
    expect(budgetPercent(100, 500)).toBe(100);
  });
});

describe("storage", () => {
  it("stamps today on create and on a stage change, and edits dates", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "מדף", status: "רעיון", budget: "500" }, now);
    if (!added.ok) throw new Error("add failed");
    const id = added.project.id;
    expect(added.project).toMatchObject({ budget: 50000, stageDates: { רעיון: "2026-12-04" } });

    const later = new Date("2026-12-10T10:00:00Z");
    expect(await updateProject(db, id, { name: "מדף", status: "בעבודה", budget: "500" }, later)).toEqual({ ok: true });
    expect((await getProject(db, id))?.stageDates).toEqual({ בעבודה: "2026-12-10" });

    await updateProject(db, id, { name: "מדף", status: "בעבודה", dates: { רעיון: "01/12/2026", בעבודה: "05/12/2026" } }, later);
    expect(await getProject(db, id)).toMatchObject({ budget: null, stageDates: { רעיון: "2026-12-01", בעבודה: "2026-12-05" } });
    expect(await updateProject(db, "nope", { name: "x", status: "רעיון" })).toEqual({ ok: false, notFound: true });
    expect(await updateProject(db, id, { name: "", status: "רעיון" })).toMatchObject({ ok: false });
  });

  it("reads old projects that have no dates or budget", async () => {
    const db = getDb();
    const old = await db.repo<Record<string, unknown> & { id: string }>("projects").create({ name: "ישן", status: "רעיון", note: "", createdAt: "2026-01-01T00:00:00Z" });
    expect(await getProject(db, old.id)).toMatchObject({ stageDates: {}, budget: null });
  });

  it("adds, lists and deletes costs; deleting a project removes them", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "מדף", status: "רעיון" }, now);
    if (!added.ok) throw new Error("add failed");
    const id = added.project.id;
    expect(await addProjectCost(db, "nope", { text: "צבע", amount: "10" })).toEqual({ ok: false, notFound: true });
    expect(await addProjectCost(db, id, { text: "", amount: "10" })).toMatchObject({ ok: false });
    const a = await addProjectCost(db, id, { text: "צבע", amount: "10" }, new Date("2026-12-04T10:00:00Z"));
    const b = await addProjectCost(db, id, { text: "מברשת", amount: "5" }, new Date("2026-12-04T09:00:00Z"));
    if (!a.ok || !b.ok) throw new Error("add failed");
    expect((await listProjectCosts(db, id)).map((c) => c.text)).toEqual(["מברשת", "צבע"]);
    const c = await addProjectCost(db, id, { text: "דבק", amount: "3" }, new Date("2026-12-04T10:00:00Z"));
    if (!c.ok) throw new Error("add failed");
    const tied = (await listProjectCosts(db, id)).slice(1).map((x) => x.id);
    expect(tied).toEqual([a.cost.id, c.cost.id].sort());
    await deleteProjectCost(db, id, c.cost.id);
    await deleteProjectCost(db, "other", a.cost.id);
    expect(await listProjectCosts(db, id)).toHaveLength(2);
    await deleteProjectCost(db, id, a.cost.id);
    expect(await listProjectCosts(db, id)).toHaveLength(1);
    await deleteProject(db, id);
    expect(await listProjectCosts(db, id)).toHaveLength(1);
    await purgeDeletedProjects(db, new Date(Date.now() + 8 * 86400000));
    expect(await listProjectCosts(db, id)).toHaveLength(0);
  });

  it("edits a cost's text and amount, and refuses bad input or other projects", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "חדר", status: "בעבודה" }, now);
    if (!added.ok) throw new Error("add failed");
    const id = added.project.id;
    const c = await addProjectCost(db, id, { text: "צבע", amount: "10" });
    if (!c.ok) throw new Error("add failed");
    expect(await updateProjectCost(db, "nope", c.cost.id, { text: "x", amount: "1" })).toEqual({ ok: false, notFound: true });
    expect(await updateProjectCost(db, id, "nope", { text: "x", amount: "1" })).toEqual({ ok: false, notFound: true });
    expect(await updateProjectCost(db, id, c.cost.id, { text: "", amount: "x" })).toMatchObject({ ok: false, errors: { text: ERRORS.costText } });
    expect(await updateProjectCost(db, id, c.cost.id, { text: "צבע", amount: "10" })).toEqual({ ok: true });
    expect(await updateProjectCost(db, id, c.cost.id, { text: "צבע לבן", amount: "12,5" }, "a@x.com")).toEqual({ ok: true });
    expect(await listProjectCosts(db, id)).toMatchObject([{ text: "צבע לבן", amount: 1250 }]);
    // Only the amount changes.
    expect(await updateProjectCost(db, id, c.cost.id, { text: "צבע לבן", amount: "₪20" })).toEqual({ ok: true });
  });
});
