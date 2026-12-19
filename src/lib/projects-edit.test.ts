import { beforeEach, describe, expect, it, vi } from "vitest";
import { COLLECTION, type AuditEvent } from "@/lib/audit";
import { getDb, resetDb } from "@/lib/db";
import {
  addProject,
  addProjectItem,
  mergeStale,
  decodeStageState,
  droppedStages,
  encodeStageState,
  ERRORS,
  getProject,
  itemFormValues,
  listProjectItems,
  restoreStage,
  setItemDone,
  staleMessage,
  updateProject,
  updateProjectItem,
  validateProject,
} from "./projects";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const dates = (a: string, b = "", c = "") => ({ רעיון: a, בעבודה: b, הושלם: c });
const A = "a@example.com";

describe("date errors per field", () => {
  it("puts a bad date under its own field", () => {
    const r = validateProject({ name: "x", status: "הושלם", dates: dates("01/12/2026", "bad") });
    expect(r).toMatchObject({ ok: false, errors: { dates: ERRORS.dates, date1: ERRORS.dates } });
    expect(r.ok === false && r.errors.date0).toBeUndefined();
  });
  it("puts a date before the stage before it under the later field", () => {
    const r = validateProject({ name: "x", status: "הושלם", dates: dates("01/12/2026", "", "01/01/2020") });
    expect(r).toMatchObject({ ok: false, errors: { dates: ERRORS.datesOrder, date2: ERRORS.datesOrder } });
  });
  it("has a placeholder without digits", () => {
    expect(ERRORS.datePlaceholder).not.toMatch(/\d/);
  });
});

describe("staleMessage", () => {
  it("builds the message", () => {
    expect(staleMessage([])).toBe(ERRORS.stale);
    expect(staleMessage(["שם", "הערה"])).toBe("מישהו שמר לפניכם: שם, הערה. בדקו ולחצו שמירה");
  });
});

describe("mergeStale", () => {
  const base = { name: "מדף", status: "רעיון", budget: "", note: "", date0: "", date1: "", date2: "" };
  it("lists their changes in form order, ignoring spaces", () => {
    expect(mergeStale(base, base, { ...base, note: "א", status: "הושלם", date2: "01/12/2026" }).theirChanges).toEqual([
      "סטטוס",
      "תאריך: הושלם",
      "הערה",
    ]);
    expect(mergeStale(base, base, { ...base, name: " מדף " }).theirChanges).toEqual([]);
  });
  it("keeps my edit and takes theirs on fields I did not touch", () => {
    const theirs = { ...base, name: "שיפוץ", budget: "7000" };
    const r = mergeStale(base, { ...base, note: "הערה שלי" }, theirs);
    expect(r.values).toMatchObject({ name: "שיפוץ", budget: "7000", note: "הערה שלי" });
    expect(r.theirChanges).toEqual(["שם", "תקציב"]);
    expect(r.conflicts).toEqual([]);
  });
  it("keeps mine and names a field both changed differently", () => {
    const r = mergeStale(base, { ...base, name: "א" }, { ...base, name: "ב" });
    expect(r.values.name).toBe("א");
    expect(r.conflicts).toEqual(["שם"]);
    expect(staleMessage(["תקציב", "הערה"], ["הערה"])).toBe(
      "מישהו שמר לפניכם: תקציב, הערה. השארנו את מה שכתבתם: הערה. בדקו ולחצו שמירה",
    );
    expect(staleMessage(["שם"], ["שם", "הערה"])).not.toMatch(/שוב|שניכם/);
    expect(staleMessage(r.theirChanges, r.conflicts)).toContain("השארנו את מה שכתבתם: שם");
  });
  it("is not a conflict when both made the same change", () => {
    const r = mergeStale(base, { ...base, note: "x" }, { ...base, note: " x " });
    expect(r.conflicts).toEqual([]);
    expect(r.theirChanges).toEqual(["הערה"]);
  });
  it("handles missing keys", () => {
    expect(mergeStale({}, {}, { budget: "5" }).values.budget).toBe("5");
    expect(mergeStale({ name: "a" }, { name: "a" }, {}).values.name).toBe("");
  });
});

describe("moving back a stage", () => {
  it("finds the stages whose dates would be dropped", () => {
    const p = { stageDates: { רעיון: "2026-12-01", בעבודה: "2026-12-02", הושלם: "2026-12-03" } };
    expect(droppedStages(p, "רעיון")).toEqual(["בעבודה", "הושלם"]);
    expect(droppedStages(p, "בעבודה")).toEqual(["הושלם"]);
    expect(droppedStages(p, "הושלם")).toEqual([]);
    expect(droppedStages({ stageDates: { רעיון: "2026-12-01" } }, "רעיון")).toEqual([]);
  });

  it("encodes and decodes the stage and dates", () => {
    const state = { status: "בעבודה" as const, stageDates: { רעיון: "2026-12-01", בעבודה: "2026-12-03" } };
    expect(encodeStageState(state)).toBe("בעבודה|2026-12-01|2026-12-03|");
    expect(decodeStageState(encodeStageState(state))).toEqual(state);
    expect(decodeStageState("?|||")).toBeUndefined();
    expect(decodeStageState("בעבודה|")).toBeUndefined();
    expect(decodeStageState("בעבודה|bad||")).toBeUndefined();
  });

  it("tells the caller what was dropped, and restores it", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "x", status: "בעבודה" }, new Date("2026-12-01T10:00:00Z"), A);
    if (!added.ok) throw new Error("add");
    const id = added.project.id;
    const form = (status: string) => ({ name: "x", status, dates: dates("", "", "") });
    expect(await updateProject(db, id, form("הושלם"), new Date("2026-12-05T10:00:00Z"), A)).toEqual({ ok: true });
    const back = await updateProject(db, id, form("בעבודה"), new Date("2026-12-06T10:00:00Z"), A);
    expect(back).toEqual({ ok: true, dropped: ["הושלם"], undo: "הושלם|||2026-12-05" });
    expect((await getProject(db, id))?.status).toBe("בעבודה");

    const state = decodeStageState(back.ok && back.undo ? back.undo : "");
    if (!state) throw new Error("state");
    expect(await restoreStage(db, id, state, new Date("2026-12-06T10:01:00Z"), A)).toBe(true);
    const restored = await getProject(db, id);
    expect(restored?.status).toBe("הושלם");
    expect(restored?.stageDates["הושלם"]).toBe("2026-12-05");
    const log = (await db.repo<AuditEvent>(COLLECTION).list()) as AuditEvent[];
    expect(log.filter((e) => e.action === "stage")).toHaveLength(3);
  });

  it("does not restore a missing project", async () => {
    const db = getDb();
    expect(await restoreStage(db, "nope", { status: "רעיון", stageDates: {} })).toBe(false);
    const added = await addProject(db, { name: "x", status: "רעיון" });
    if (!added.ok) throw new Error("add");
    const real = db.repo.bind(db);
    vi.spyOn(db, "repo").mockImplementation(((name: string) => ({ ...real(name), mutate: async () => undefined })) as typeof db.repo);
    expect(await restoreStage(db, added.project.id, { status: "רעיון", stageDates: {} })).toBe(false);
    vi.restoreAllMocks();
  });
});

describe("updateProjectItem", () => {
  async function setup() {
    const db = getDb();
    const added = await addProject(db, { name: "מדף", status: "בעבודה" });
    if (!added.ok) throw new Error("add");
    const projectId = added.project.id;
    const buy = await addProjectItem(db, projectId, "buy", { text: "ברגים 4 מ״מ", price: "180", storeId: "s1" }, new Date("2026-12-01T10:00:00Z"), A);
    const task = await addProjectItem(db, projectId, "task", { text: "לקדוח" }, new Date("2026-12-01T10:01:00Z"), A);
    if (!buy.ok || !task.ok) throw new Error("item");
    return { db, projectId, buy: buy.item, task: task.item };
  }
  const events = async (db: ReturnType<typeof getDb>) =>
    ((await db.repo<AuditEvent>(COLLECTION).list()) as AuditEvent[]).filter((e) => e.action === "edit");

  it("changes text, price and store; keeps done, place and logs the change", async () => {
    const { db, projectId, buy } = await setup();
    await setItemDone(db, projectId, buy.id, true, A);
    expect(await updateProjectItem(db, projectId, buy.id, { text: "ברגים 5 מ״מ", price: "210.5", storeId: "s2" }, A)).toEqual({ ok: true });
    const [saved] = (await listProjectItems(db, projectId)).filter((i) => i.id === buy.id);
    expect(saved).toMatchObject({ text: "ברגים 5 מ״מ", price: 21050, storeId: "s2", done: true, createdAt: buy.createdAt });
    const [e] = await events(db);
    expect(e.label).toBe("מדף · לקנות: ברגים 5 מ״מ");
    expect(e.changes.map((c) => c.field)).toEqual(["text", "price", "store"]);
  });

  it("clears the price, and logs nothing when nothing changed", async () => {
    const { db, projectId, buy } = await setup();
    expect(await updateProjectItem(db, projectId, buy.id, { text: "ברגים 4 מ״מ", price: "180", storeId: "s1" }, A)).toEqual({ ok: true });
    expect(await events(db)).toHaveLength(0);
    await updateProjectItem(db, projectId, buy.id, { text: "ברגים 4 מ״מ", price: "", storeId: "s1" }, A);
    const [e] = await events(db);
    expect(e.changes).toEqual([{ field: "price", from: "₪180", to: "" }]);
    await updateProjectItem(db, projectId, buy.id, { text: "ברגים 4 מ״מ", price: "7", storeId: "s1" }, A);
    expect((await events(db)).at(-1)?.changes).toEqual([{ field: "price", from: "", to: "₪7" }]);
  });

  it("edits a task text only", async () => {
    const { db, projectId, task } = await setup();
    await updateProjectItem(db, projectId, task.id, { text: "לקדוח חורים", price: "5", storeId: "s1" }, A);
    const saved = (await listProjectItems(db, projectId)).find((i) => i.id === task.id);
    expect(saved).toMatchObject({ text: "לקדוח חורים", price: null, storeId: "" });
  });

  it("refuses wrong input, a foreign project and a missing item", async () => {
    const { db, projectId, buy } = await setup();
    expect(await updateProjectItem(db, projectId, buy.id, { text: " ", price: "x" })).toMatchObject({
      ok: false,
      errors: { text: ERRORS.text, price: ERRORS.price },
    });
    expect(await updateProjectItem(db, "other", buy.id, { text: "א" })).toEqual({ ok: false, notFound: true });
    expect(await updateProjectItem(db, projectId, "nope", { text: "א" })).toEqual({ ok: false, notFound: true });
    expect((await listProjectItems(db, projectId)).find((i) => i.id === buy.id)?.text).toBe("ברגים 4 מ״מ");
  });

  it("builds form values", () => {
    expect(itemFormValues({ text: "א", price: 21050, storeId: "s" })).toEqual({ text: "א", price: "210.5", storeId: "s" });
    expect(itemFormValues({ text: "א", price: null, storeId: "" })).toEqual({ text: "א", price: "", storeId: "" });
  });
});
