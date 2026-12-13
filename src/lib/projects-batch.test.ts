import { beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addProject,
  ERRORS,
  getProject,
  projectFormValues,
  projectVersion,
  sortItemsStable,
  updateProject,
  validateCost,
  validateItem,
  validateProject,
  type Project,
  type ProjectItem,
} from "./projects";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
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

describe("note line breaks", () => {
  it("counts a CRLF line break as one character", () => {
    const note = "א\r\n".repeat(250);
    expect(note.length).toBe(750);
    const r = validateProject({ name: "x", status: "רעיון", note });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.note).toBe("א\n".repeat(249) + "א");
    expect(validateProject({ name: "x", status: "רעיון", note: "א\r".repeat(501) }).ok).toBe(false);
  });
});

describe("amounts over the maximum", () => {
  it("says too big for budget, price and cost", () => {
    expect(validateProject({ name: "x", status: "רעיון", budget: "99999999" })).toMatchObject({ errors: { budget: ERRORS.budgetTooBig } });
    expect(validateProject({ name: "x", status: "רעיון", budget: "abc" })).toMatchObject({ errors: { budget: ERRORS.budget } });
    expect(validateItem("buy", { text: "x", price: "99999999" })).toMatchObject({ errors: { price: ERRORS.priceTooBig } });
    expect(validateItem("buy", { text: "x", price: "0" })).toMatchObject({ errors: { price: ERRORS.price } });
    expect(validateCost({ text: "x", amount: "2000000" })).toMatchObject({ errors: { amount: ERRORS.costTooBig } });
    expect(validateCost({ text: "x", amount: "-1" })).toMatchObject({ errors: { amount: ERRORS.costAmount } });
  });
});

describe("stage dates", () => {
  const dates = (a: string, b = "", c = "") => ({ רעיון: a, בעבודה: b, הושלם: c });
  it("refuses a stage dated before the stage before it", () => {
    const r = validateProject({ name: "x", status: "הושלם", dates: dates("01/12/2026", "05/12/2026", "01/01/2020") });
    expect(r).toMatchObject({ ok: false, errors: { dates: ERRORS.datesOrder } });
    expect(validateProject({ name: "x", status: "הושלם", dates: dates("01/12/2026", "bad", "01/01/2020") })).toMatchObject({
      errors: { dates: ERRORS.dates },
    });
    expect(validateProject({ name: "x", status: "הושלם", dates: dates("01/12/2026", "", "05/12/2026") }).ok).toBe(true);
  });
  it.each([
    ["01/01/2030", false],
    ["14/12/2026", false],
    ["13/12/2026", true],
    ["01/06/2025", true],
    ["1.6.2025", true],
  ])("future stage dates: %s ok=%s", (text, ok) => {
    const r = validateProject({ name: "x", status: "בעבודה", dates: dates("", text) }, "2026-12-13");
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.errors).toMatchObject({ dates: ERRORS.dateFuture, date1: ERRORS.dateFuture });
  });
  it("refuses a future stage date when saving", async () => {
    const db = getDb();
    const now = new Date("2026-12-13T10:00:00Z");
    const r = await addProject(db, { name: "x", status: "בעבודה", dates: dates("", "01/01/2030") }, now);
    expect(r).toMatchObject({ ok: false, errors: { dates: ERRORS.dateFuture } });
  });
  it("does not check dates when the status is invalid", () => {
    expect(validateProject({ name: "x", status: "?", dates: dates("01/12/2026") })).toMatchObject({ errors: { status: ERRORS.status } });
  });
  it("drops the dates of stages after the current one", () => {
    const r = validateProject({ name: "x", status: "בעבודה", dates: dates("01/12/2026", "05/12/2026", "01/01/2020") });
    expect(r.ok && r.value.stageDates).toEqual({ רעיון: "2026-12-01", בעבודה: "2026-12-05" });
  });
  it("sets today when a reopened project is finished again", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "x", status: "בעבודה" }, new Date("2026-12-01T10:00:00Z"));
    if (!added.ok) throw new Error("add");
    const id = added.project.id;
    const form = (status: string, d = dates("", "", "")) => ({ name: "x", status, dates: d });
    await updateProject(db, id, form("הושלם", dates("", "", "05/12/2026")), new Date("2026-12-05T10:00:00Z"));
    expect((await getProject(db, id))?.stageDates["הושלם"]).toBe("2026-12-05");
    // Reopen: the form resends the stored done date, which is dropped.
    await updateProject(db, id, form("בעבודה", dates("", "", "05/12/2026")), new Date("2026-12-06T10:00:00Z"));
    expect((await getProject(db, id))?.stageDates["הושלם"]).toBeUndefined();
    await updateProject(db, id, form("הושלם"), new Date("2026-12-20T10:00:00Z"));
    expect((await getProject(db, id))?.stageDates["הושלם"]).toBe("2026-12-20");
  });
});

describe("stale edit form", () => {
  it("refuses a save made from an old version and returns the current project", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "מדפים", status: "בעבודה" }, new Date("2026-12-01T10:00:00Z"));
    if (!added.ok) throw new Error("add");
    const id = added.project.id;
    const loaded = projectVersion(added.project);
    expect(loaded).toBe("2026-12-01T10:00:00.000Z");

    const dafna = await updateProject(db, id, { name: "מדפים", status: "הושלם", version: loaded }, new Date("2026-12-05T10:00:00Z"));
    expect(dafna).toEqual({ ok: true });

    const edo = await updateProject(db, id, { name: "מדפים", status: "בעבודה", note: "הערה", version: loaded }, new Date("2026-12-05T11:00:00Z"));
    expect(edo).toMatchObject({ ok: false, errors: { version: ERRORS.stale }, stale: { status: "הושלם" } });
    expect((await getProject(db, id))?.status).toBe("הושלם");
    expect((await getProject(db, id))?.note).toBe("");

    const current = projectVersion((await getProject(db, id)) as Project);
    expect(current).toBe("2026-12-05T10:00:00.000Z");
    expect(await updateProject(db, id, { name: "מדפים", status: "הושלם", note: "א", version: current })).toEqual({ ok: true });
    // No version: the check is skipped.
    expect(await updateProject(db, id, { name: "מדפים", status: "הושלם", note: "ב" })).toEqual({ ok: true });
  });

  it("reports a project deleted while it was being saved", async () => {
    const db = getDb();
    const added = await addProject(db, { name: "x", status: "רעיון" });
    if (!added.ok) throw new Error("add");
    const real = db.repo.bind(db);
    vi.spyOn(db, "repo").mockImplementation(((name: string) => ({ ...real(name), mutate: async () => undefined })) as typeof db.repo);
    expect(await updateProject(db, added.project.id, { name: "x", status: "רעיון" })).toEqual({ ok: false, notFound: true });
    vi.restoreAllMocks();
  });

  it("builds form values", () => {
    const base: Project = {
      id: "a",
      name: "סלון",
      status: "רעיון",
      note: "",
      stageDates: { רעיון: "2026-12-01" },
      budget: 15050,
      createdAt: "c",
      updatedAt: "v2",
    };
    expect(projectFormValues(base)).toEqual({
      name: "סלון",
      status: "רעיון",
      note: "",
      budget: "150.5",
      version: "v2",
      date0: "01/12/2026",
      date1: "",
      date2: "",
    });
    expect(projectFormValues({ ...base, budget: null, updatedAt: undefined })).toMatchObject({ budget: "", version: "c" });
  });
});

describe("sortItemsStable", () => {
  it("keeps a ticked row in place until the next load", () => {
    const rows = [item("a", { createdAt: "1" }), item("b", { createdAt: "2" }), item("c", { createdAt: "3" })];
    const seen = new Map([["a", false], ["b", false], ["c", false]]);
    const ticked = rows.map((r) => (r.id === "a" ? { ...r, done: true } : r));
    expect(sortItemsStable(ticked, seen).map((r) => r.id)).toEqual(["a", "b", "c"]);
    expect(sortItemsStable(ticked, new Map()).map((r) => r.id)).toEqual(["b", "c", "a"]);
    expect(sortItemsStable([...ticked, item("d", { createdAt: "4" })], seen).map((r) => r.id)).toEqual(["a", "b", "c", "d"]);
    expect(sortItemsStable([item("y", { createdAt: "1" }), item("x", { createdAt: "1" })], new Map()).map((r) => r.id)).toEqual(["x", "y"]);
  });
});
