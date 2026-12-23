import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  activeProjectsText,
  addProject,
  addProjectItem,
  buyTotal,
  plannedTotal,
  countActive,
  countItems,
  countsText,
  CREATE_STATUSES,
  DEFAULT_STATUS,
  ERRORS,
  STATUSES,
  deleteProject,
  purgeDeletedProjects,
  deleteProjectItem,
  getProject,
  isKind,
  isStatus,
  itemLine,
  typedItemLine,
  typedPriceLabel,
  priceLabel,
  listOpenTasks,
  listProjectItems,
  hasBuyPrice,
  homeProjectsText,
  listProjects,
  loadProjectSummaries,
  nextTask,
  nextTaskText,
  taskProgress,
  setItemDone,
  sortItems,
  sortProjects,
  splitProjects,
  updateProject,
  validateItem,
  validateProject,
  type Project,
  type ProjectItem,
} from "./projects";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const project = (id: string, o: Partial<Project> = {}): Project => ({
  id,
  name: "סלון",
  status: "רעיון",
  note: "",
  stageDates: {},
  budget: null,
  createdAt: "2026-12-04T08:00:00.000Z",
  ...o,
});

const item = (id: string, o: Partial<ProjectItem> = {}): ProjectItem => ({
  id,
  projectId: "p",
  kind: "task",
  text: "לצבוע",
  price: null,
  storeId: "",
  done: false,
  checked: false,
  createdAt: "2026-12-04T08:00:00.000Z",
  ...o,
});

describe("create statuses", () => {
  it("orders statuses idea, in progress, done and defaults to idea", () => {
    expect([...STATUSES]).toEqual(["רעיון", "בעבודה", "הושלם"]);
    expect(DEFAULT_STATUS).toBe("בעבודה");
    expect(CREATE_STATUSES).toEqual(["רעיון", "בעבודה"]);
  });

  it("does not create a project as done", async () => {
    expect(await addProject(getDb(), { name: "ישן", status: "הושלם" })).toEqual({
      ok: false,
      errors: { status: ERRORS.status },
    });
  });
});

describe("guards", () => {
  it("knows statuses and kinds", () => {
    expect(isStatus("בעבודה")).toBe(true);
    expect(isStatus("x")).toBe(false);
    expect(isKind("buy")).toBe(true);
    expect(isKind("x")).toBe(false);
  });
});

describe("validateProject", () => {
  it("accepts and trims", () => {
    expect(validateProject({ name: " מדף ", status: "בעבודה", note: " עץ " })).toEqual({
      ok: true,
      value: { name: "מדף", status: "בעבודה", note: "עץ", budget: null, stageDates: {} },
    });
    expect(validateProject({ name: "מדף", status: "רעיון" })).toMatchObject({ ok: true, value: { note: "" } });
  });
  it("rejects bad input", () => {
    expect(validateProject({})).toEqual({
      ok: false,
      errors: { name: expect.any(String), status: expect.any(String) },
    });
    expect(validateProject({ name: "x".repeat(81), status: "רעיון" })).toMatchObject({ ok: false });
    const r = validateProject({ name: "a", status: "רעיון", note: "x".repeat(501) });
    expect(r).toMatchObject({ ok: false, errors: { note: expect.any(String) } });
  });
  it.each([
    ["31/02/2026", "אין 31 בפברואר"],
    ["31.4.2026", "אין 31 באפריל"],
    ["5/13/2026", "התאריך לא קיים"],
    ["0/5/2026", "התאריך לא קיים"],
    ["אתמול", "התאריך צריך להיות בצורה יום/חודש/שנה, למשל 03/12/2026"],
    ["2026", "התאריך צריך להיות בצורה יום/חודש/שנה, למשל 03/12/2026"],
  ])("says why stage date %s is wrong", (raw, message) => {
    expect(validateProject({ name: "a", status: "רעיון", dates: { רעיון: raw } })).toMatchObject({
      ok: false,
      errors: { dates: message, date0: message },
    });
  });
});

describe("validateItem", () => {
  it("accepts a task and ignores its price", () => {
    expect(validateItem("task", { text: " לצבוע ", price: "5" })).toEqual({
      ok: true,
      value: { text: "לצבוע", price: null, storeId: "" },
    });
  });
  it("accepts a to-buy item with or without price", () => {
    expect(validateItem("buy", { text: "צבע", price: "120.5" })).toEqual({
      ok: true,
      value: { text: "צבע", price: 12050, storeId: "" },
    });
    expect(validateItem("buy", { text: "צבע" })).toEqual({ ok: true, value: { text: "צבע", price: null, storeId: "" } });
    expect(validateItem("buy", { text: "צבע", price: "  " })).toMatchObject({ ok: true });
  });
  it("keeps the store of a to-buy item only", () => {
    expect(validateItem("buy", { text: "צבע", storeId: " s1 " })).toMatchObject({ value: { storeId: "s1" } });
    expect(validateItem("task", { text: "צבע", storeId: "s1" })).toMatchObject({ value: { storeId: "" } });
  });
  it("rejects bad input", () => {
    expect(validateItem("task", {})).toMatchObject({ ok: false, errors: { text: expect.any(String) } });
    expect(validateItem("task", { text: "x".repeat(201) })).toMatchObject({ ok: false });
    expect(validateItem("buy", { text: "צבע", price: "abc" })).toMatchObject({
      ok: false,
      errors: { price: expect.any(String) },
    });
    expect(validateItem("buy", { text: "צבע", price: "0" })).toMatchObject({ ok: false });
  });
});

describe("sorting", () => {
  it("orders by status, then name", () => {
    const sorted = sortProjects([
      project("1", { name: "ב", status: "הושלם" }),
      project("2", { name: "ב", status: "רעיון" }),
      project("3", { name: "ג", status: "בעבודה" }),
      project("4", { name: "א", status: "רעיון" }),
      project("5", { name: "א", status: "רעיון" }),
    ]);
    expect(sorted.map((p) => p.id)).toEqual(["3", "4", "5", "2", "1"]);
  });
  it("splits active and done", () => {
    const { active, done } = splitProjects([
      project("1", { status: "הושלם" }),
      project("2", { status: "רעיון" }),
      project("3", { status: "בעבודה" }),
    ]);
    expect(active.map((p) => p.id)).toEqual(["3", "2"]);
    expect(done.map((p) => p.id)).toEqual(["1"]);
  });
  it("puts ticked items last, oldest first", () => {
    const sorted = sortItems([
      item("a", { done: true, createdAt: "1" }),
      item("c", { createdAt: "3" }),
      item("b", { createdAt: "2" }),
      item("d", { createdAt: "2" }),
    ]);
    expect(sorted.map((i) => i.id)).toEqual(["b", "d", "c", "a"]);
  });
});

describe("counts and totals", () => {
  const all = [
    item("1"),
    item("2", { done: true }),
    item("3", { kind: "buy", price: 1000 }),
    item("4", { kind: "buy" }),
    item("5", { kind: "buy", price: 500, done: true }),
  ];
  it("counts open tasks and open to-buy items", () => {
    expect(countItems(all)).toEqual({ openTasks: 1, toBuy: 2 });
    expect(countItems([])).toEqual({ openTasks: 0, toBuy: 0 });
  });
  it("totals open to-buy prices", () => {
    expect(buyTotal(all)).toBe(1000);
    expect(buyTotal([])).toBe(0);
  });
  it("planned spend is null without a priced open to-buy item", () => {
    expect(plannedTotal(all)).toBe(1000);
    expect(plannedTotal([])).toBeNull();
    expect(plannedTotal([item("4", { kind: "buy" }), item("5", { kind: "buy", price: 500, done: true })])).toBeNull();
  });
  it("writes the texts", () => {
    expect(countsText({ openTasks: 3, toBuy: 2 })).toBe("3 משימות פתוחות · 2 לקנות");
    expect(countsText({ openTasks: 1, toBuy: 1 })).toBe("משימה אחת פתוחה · פריט אחד לקנות");
    expect(countsText({ openTasks: 0, toBuy: 0 })).toBe("אין משימות פתוחות · אין מה לקנות");
    expect(itemLine({ text: "צבע", price: null })).toBe("צבע");
    expect(itemLine({ text: "צבע", price: 12050 })).toBe("צבע · ₪120.50");
    expect(typedItemLine("צבע", "")).toBe("צבע");
  });

  it.each([
    ["1200", "₪1,200"],
    ["1200.00", "₪1,200"],
    ["1,200", "₪1,200"],
    ["1200.5", "₪1,200.50"],
    ["1200,5", "₪1,200.50"],
    ["₪1200", "₪1,200"],
    ["120", "₪120"],
    [" 80 ", "₪80"],
  ])("typedItemLine formats the typed price %s", (typed, shown) => {
    expect(typedItemLine(" ארון כיור 80 ", typed)).toBe(`ארון כיור 80 · ${shown}`);
  });

  it.each([
    [null, ""],
    [3000, "₪30"],
    [320000, "₪3,200"],
    [12050, "₪120.50"],
  ])("priceLabel of %s is %s", (price, shown) => {
    expect(priceLabel(price)).toBe(shown);
  });

  it.each([
    ["", ""],
    ["  ", ""],
    ["abc", ""],
    ["30", "₪30"],
    ["1,5", "₪1.50"],
    ["3200", "₪3,200"],
    ["₪30", "₪30"],
  ])("typedPriceLabel of %j is %j", (typed, shown) => {
    expect(typedPriceLabel(typed)).toBe(shown);
  });

  it("typedItemLine drops a price that is not a number", () => {
    expect(typedItemLine("ארון", "abc")).toBe("ארון");
    expect(typedItemLine("ארון", "   ")).toBe("ארון");
  });

  it("describes counts", () => {
    expect(activeProjectsText(0)).toBe("אין פרויקט פעיל");
    expect(activeProjectsText(1)).toBe("פרויקט אחד בעבודה");
    expect(activeProjectsText(3)).toBe("3 פרויקטים בעבודה");
  });
});

describe("progress", () => {
  const all = [
    item("1", { text: "ב", createdAt: "2" }),
    item("2", { done: true }),
    item("3", { text: "א", createdAt: "1" }),
    item("4", { kind: "buy" }),
  ];
  it("counts tasks only", () => {
    expect(taskProgress(all)).toEqual({ done: 1, total: 3 });
    expect(taskProgress([])).toEqual({ done: 0, total: 0 });
  });
  it("finds the oldest open task", () => {
    expect(nextTask(all)).toBe("א");
    expect(nextTask([item("1", { done: true }), item("2", { kind: "buy" })])).toBeUndefined();
  });
});

describe("storage", () => {
  it("adds, reads, lists and updates a project", async () => {
    const db = getDb();
    expect(await addProject(db, {})).toMatchObject({ ok: false });
    const r = await addProject(db, { name: "מדף", status: "רעיון" }, new Date("2026-12-04T08:00:00Z"));
    if (!r.ok) throw new Error("expected ok");
    expect(r.project.createdAt).toBe("2026-12-04T08:00:00.000Z");
    expect(await getProject(db, r.project.id)).toMatchObject({ name: "מדף" });
    expect(await listProjects(db)).toHaveLength(1);

    expect(await updateProject(db, "nope", { name: "x", status: "רעיון" })).toEqual({ ok: false, notFound: true });
    expect(await updateProject(db, r.project.id, { name: "" })).toMatchObject({ ok: false, errors: {} });
    expect(await updateProject(db, r.project.id, { name: "מדף גבוה", status: "בעבודה", note: "n" })).toEqual({
      ok: true,
    });
    expect(await getProject(db, r.project.id)).toMatchObject({ name: "מדף גבוה", status: "בעבודה", note: "n" });
    expect(await countActive(db)).toBe(1);
  });

  it("adds items, ticks and deletes them inside their project only", async () => {
    const db = getDb();
    const a = await addProject(db, { name: "א", status: "בעבודה" });
    const b = await addProject(db, { name: "ב", status: "רעיון" });
    if (!a.ok || !b.ok) throw new Error("expected ok");

    expect(await addProjectItem(db, "nope", "task", { text: "x" })).toEqual({ ok: false, notFound: true });
    expect(await addProjectItem(db, a.project.id, "task", { text: "" })).toMatchObject({ ok: false });
    const t = await addProjectItem(db, a.project.id, "task", { text: "לצבוע" });
    const g = await addProjectItem(db, a.project.id, "buy", { text: "צבע", price: "50" });
    if (!t.ok || !g.ok) throw new Error("expected ok");

    expect(g.item.storeId).toBe("");
    // Saved before stores existed: no storeId field.
    const legacy = await db.repo<{ id: string; projectId: string; kind: string; text: string; price: null; done: boolean; createdAt: string }>("project-items").create({
      projectId: a.project.id, kind: "buy", text: "ישן", price: null, done: false, createdAt: "2026-01-01T00:00:00Z",
    });
    expect((await listProjectItems(db, a.project.id)).every((i) => i.storeId === "" && i.checked === false)).toBe(true);
    expect((await loadProjectSummaries(db)).active.find((x) => x.project.name === "א")?.counts.toBuy).toBe(2);
    await db.repo("project-items").delete(legacy.id);

    await setItemDone(db, b.project.id, t.item.id, true); // wrong project: ignored
    expect((await listProjectItems(db, a.project.id)).find((i) => i.id === t.item.id)?.done).toBe(false);
    await setItemDone(db, a.project.id, t.item.id, true);
    const list = await listProjectItems(db, a.project.id);
    expect(list.map((i) => i.id)).toEqual([g.item.id, t.item.id]);

    await deleteProjectItem(db, b.project.id, g.item.id); // wrong project: ignored
    expect(await listProjectItems(db, a.project.id)).toHaveLength(2);
    await deleteProjectItem(db, a.project.id, g.item.id);
    expect(await listProjectItems(db, a.project.id)).toHaveLength(1);
    await setItemDone(db, a.project.id, "nope", true);
  });

  it("builds summaries and deletes a project with its items", async () => {
    const db = getDb();
    const a = await addProject(db, { name: "א", status: "בעבודה" });
    const b = await addProject(db, { name: "ב", status: "רעיון" });
    if (!a.ok || !b.ok) throw new Error("expected ok");
    await updateProject(db, b.project.id, { name: "ב", status: "הושלם", note: "" });
    await addProjectItem(db, a.project.id, "task", { text: "x" });
    await addProjectItem(db, a.project.id, "buy", { text: "y" });
    await addProjectItem(db, b.project.id, "task", { text: "z" });

    const s = await loadProjectSummaries(db);
    expect(s.active.map((x) => [x.project.name, x.counts, x.progress, x.next])).toEqual([
      ["א", { openTasks: 1, toBuy: 1 }, { done: 0, total: 1 }, "x"],
    ]);
    expect(s.done.map((x) => x.project.name)).toEqual(["ב"]);

    await deleteProject(db, a.project.id);
    expect(await getProject(db, a.project.id)).toBeUndefined();
    // Soft delete: the content stays until the purge.
    expect(await listProjectItems(db, a.project.id)).toHaveLength(2);
    await purgeDeletedProjects(db, new Date(Date.now() + 8 * 86400000));
    expect(await listProjectItems(db, a.project.id)).toEqual([]);
    expect(await listProjectItems(db, b.project.id)).toHaveLength(1);
    expect(await countActive(db)).toBe(0);
  });
});

describe("nextTaskText", () => {
  it("picks the oldest open task of the first project that has one", () => {
    const projects = [project("a", { name: "א", status: "רעיון" }), project("b", { name: "ב", status: "בעבודה" })];
    const tasks = [
      item("1", { projectId: "a", text: "רעיון" }),
      item("2", { projectId: "b", text: "סגור", done: true }),
      item("3", { projectId: "b", text: "שני", createdAt: "2026-12-04T09:00:00.000Z" }),
      item("4", { projectId: "b", text: "ראשון" }),
    ];
    expect(nextTaskText(projects, tasks)).toBe("הבא: ראשון · ב");
    expect(nextTaskText([projects[1]], [item("5", { projectId: "b", done: true })])).toBeUndefined();
    expect(nextTaskText([], tasks)).toBeUndefined();
  });
});

describe("listOpenTasks", () => {
  it("lists open tasks only", async () => {
    const db = getDb();
    const a = await addProject(db, { name: "א", status: "בעבודה" });
    if (!a.ok) throw new Error("expected ok");
    const t = await addProjectItem(db, a.project.id, "task", { text: "פתוח" });
    const d = await addProjectItem(db, a.project.id, "task", { text: "סגור" });
    await addProjectItem(db, a.project.id, "buy", { text: "צבע" });
    if (!t.ok || !d.ok) throw new Error("expected ok");
    await setItemDone(db, a.project.id, d.item.id, true);
    expect((await listOpenTasks(db)).map((i) => i.text)).toEqual(["פתוח"]);
  });
});

describe("hasBuyPrice", () => {
  it("is true only when an open to-buy item has a price", () => {
    expect(hasBuyPrice([item("1", { kind: "buy", price: null })])).toBe(false);
    expect(hasBuyPrice([item("1", { kind: "buy", price: 500, done: true })])).toBe(false);
    expect(hasBuyPrice([item("1", { kind: "task", price: 500 })])).toBe(false);
    expect(hasBuyPrice([item("1", { kind: "buy", price: 500 })])).toBe(true);
  });
});

describe("homeProjectsText", () => {
  const t = (id: string, projectId: string, text: string) => item(id, { projectId, text });
  it("prefers the next task of an active project", () => {
    const ps = [project("a", { name: "א", status: "בעבודה" }), project("b", { name: "ב", status: "רעיון" })];
    expect(homeProjectsText(ps, [t("1", "a", "x"), t("2", "b", "y")])).toBe("הבא: x · א");
  });
  it("counts active projects without open tasks", () => {
    expect(homeProjectsText([project("a", { status: "בעבודה" })], [])).toBe("פרויקט אחד בעבודה");
  });
  it("falls back to the newest unfinished project with an open task", () => {
    const ps = [
      project("a", { name: "א", status: "רעיון", createdAt: "2026-01-01" }),
      project("b", { name: "ב", status: "רעיון", createdAt: "2026-02-01" }),
      project("c", { name: "ג", status: "רעיון", createdAt: "2026-03-01" }),
      project("d", { name: "ד", status: "הושלם", createdAt: "2026-04-01" }),
    ];
    expect(homeProjectsText(ps, [t("1", "a", "x"), t("2", "b", "y"), t("3", "d", "z")])).toBe("הבא: y · ב");
    expect(homeProjectsText(ps, [])).toBe("3 רעיונות");
    const same = [project("x", { name: "איקס", status: "רעיון" }), project("y", { name: "וואי", status: "רעיון" })];
    expect(homeProjectsText(same, [t("1", "x", "a"), t("2", "y", "b")])).toBe("הבא: a · איקס");
  });
});
