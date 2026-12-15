import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { COLLECTION, loadHistory, type AuditEvent } from "./audit";
import { loadAllProjects } from "./audit-project-list";
import { logProject, logProjectSave, photoLabel, projectSnapshot, taskLabel } from "./audit-projects";
import type { Db } from "@/lib/db";
import { createMemoryDb } from "@/lib/db/memory";
import { createMemoryPhotoStore } from "./photo-store";
import { addProjectPhoto, deleteAllProjectPhotos, deleteProjectPhoto, listProjectPhotos } from "./project-photos";
import {
  addProject,
  addProjectCost,
  addProjectItem,
  deleteProject,
  deleteProjectCost,
  deleteProjectItem,
  listProjectItems,
  setItemDone,
  updateProject,
} from "./projects";

const T0 = new Date("2026-12-05T10:00:00Z");

// Calls without an explicit `now` (done, delete of a task or photo) use the clock: keep it after T0.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-05T11:00:00Z"));
});
afterEach(() => vi.useRealTimers());
const A = "a@x.com";
const events = async (db: Db) => (await db.repo<AuditEvent>(COLLECTION).list({ orderBy: { field: "at" } })) as AuditEvent[];
const summary = async (db: Db) => (await events(db)).map((e) => `${e.action}|${e.label}|${e.changes.map((c) => `${c.field}:${c.from}>${c.to}`).join(",")}`);

async function newProject(db: Db, name = "סלון", status = "רעיון", actor = A) {
  const r = await addProject(db, { name, status }, T0, actor);
  if (!r.ok) throw new Error("project");
  return r.project;
}

describe("logProject", () => {
  it("writes nothing without an actor", async () => {
    const db = createMemoryDb();
    await logProject(db, "", "add", { id: "p", name: "סלון" });
    expect(await events(db)).toHaveLength(0);
  });

  it("writes a project event with the project as entity", async () => {
    const db = createMemoryDb();
    await logProject(db, A, "add", { id: "p", name: "סלון" });
    const [e] = await events(db);
    expect(e).toMatchObject({ section: "projects", action: "add", entityId: "p", label: "סלון", actor: A, source: "ידני" });
  });
});

describe("labels and snapshot", () => {
  it("builds task and photo labels", () => {
    expect(taskLabel({ id: "p", name: "סלון" }, "לצבוע")).toBe("סלון · משימה: לצבוע");
    expect(photoLabel({ id: "p", name: "סלון" }, "בעבודה")).toBe("סלון · תמונה (בעבודה)");
  });

  it("snapshots stage and dates, with an empty since when unknown", () => {
    expect(projectSnapshot({ status: "בעבודה", stageDates: { בעבודה: "2026-12-03" }, createdAt: "2026-12-01T08:00:00Z" })).toEqual({
      stage: "בעבודה",
      created: "2026-12-01",
      since: "2026-12-03",
    });
    expect(projectSnapshot({ status: "רעיון", stageDates: {}, createdAt: "2026-12-01T08:00:00Z" }).since).toBe("");
  });
});

describe("logProjectSave", () => {
  const before = { id: "p", name: "סלון", status: "רעיון" as const };
  it("logs a rename and a stage change as two events", async () => {
    const db = createMemoryDb();
    await logProjectSave(db, A, before, { name: "מרפסת", status: "בעבודה" }, T0);
    expect(await summary(db)).toEqual(["edit|מרפסת|name:סלון>מרפסת", "stage|מרפסת|status:רעיון>בעבודה"]);
  });

  it("logs nothing when neither changed", async () => {
    const db = createMemoryDb();
    await logProjectSave(db, A, before, { name: "סלון", status: "רעיון" }, T0);
    expect(await events(db)).toHaveLength(0);
  });
});

describe("project events", () => {
  it("records create, rename, stage change and delete", async () => {
    const db = createMemoryDb();
    const p = await newProject(db);
    await updateProject(db, p.id, { name: "סלון חדש", status: "בעבודה" }, T0, A);
    await updateProject(db, p.id, { name: "סלון חדש", status: "בעבודה", note: "הערה" }, T0, A);
    await deleteProject(db, p.id, A, T0);
    expect(await summary(db)).toEqual([
      "add|סלון|",
      "edit|סלון חדש|name:סלון>סלון חדש",
      "stage|סלון חדש|status:רעיון>בעבודה",
      "delete|סלון חדש|",
    ]);
    const del = (await events(db)).find((e) => e.action === "delete");
    expect(del?.snapshot).toMatchObject({ stage: "בעבודה", created: "2026-12-05" });
  });

  it("records nothing for a failed save, an unknown project, or no actor", async () => {
    const db = createMemoryDb();
    expect((await addProject(db, { name: "", status: "רעיון" }, T0, A)).ok).toBe(false);
    const p = await newProject(db, "x", "רעיון", "");
    expect((await updateProject(db, p.id, { name: "", status: "רעיון" }, T0, A)).ok).toBe(false);
    expect((await updateProject(db, "nope", { name: "y", status: "רעיון" }, T0, A)).ok).toBe(false);
    await updateProject(db, p.id, { name: "z", status: "בעבודה" });
    await deleteProject(db, "nope", A);
    await deleteProject(db, p.id);
    expect(await events(db)).toHaveLength(0);
  });
});

describe("task events", () => {
  it("records add, done, undone and delete of a task, and add, tick and delete of a to-buy item", async () => {
    const db = createMemoryDb();
    const p = await newProject(db);
    await db.repo<AuditEvent>(COLLECTION).list().then((all) => Promise.all(all.map((e) => db.repo(COLLECTION).delete(e.id))));
    const task = await addProjectItem(db, p.id, "task", { text: "לצבוע" }, T0, A);
    const buy = await addProjectItem(db, p.id, "buy", { text: "צבע" }, T0, A);
    if (!task.ok || !buy.ok) throw new Error("items");
    await setItemDone(db, p.id, task.item.id, true, A);
    await setItemDone(db, p.id, task.item.id, true, A);
    await setItemDone(db, p.id, task.item.id, false, A);
    await setItemDone(db, p.id, buy.item.id, true, A);
    await setItemDone(db, p.id, buy.item.id, false, A);
    await setItemDone(db, p.id, buy.item.id, true, A);
    await setItemDone(db, "other", task.item.id, true, A);
    await deleteProjectItem(db, p.id, buy.item.id, A);
    await deleteProjectItem(db, "other", task.item.id, A);
    await deleteProjectItem(db, p.id, task.item.id, A);
    expect(await summary(db)).toEqual([
      "add|סלון · משימה: לצבוע|",
      "add|סלון · לקנות: צבע|",
      "done|סלון · משימה: לצבוע|",
      "undone|סלון · משימה: לצבוע|",
      "tick|סלון · לקנות: צבע|",
      "untick|סלון · לקנות: צבע|",
      "tick|סלון · לקנות: צבע|",
      "delete|סלון · לקנות: צבע|",
      "delete|סלון · משימה: לצבוע|",
    ]);
    expect(await listProjectItems(db, p.id)).toHaveLength(0);
  });

  it("records adding and deleting a cost", async () => {
    const db = createMemoryDb();
    const p = await newProject(db);
    await db.repo<AuditEvent>(COLLECTION).list().then((all) => Promise.all(all.map((e) => db.repo(COLLECTION).delete(e.id))));
    const cost = await addProjectCost(db, p.id, { text: "צבע", amount: "50" }, T0, A);
    if (!cost.ok) throw new Error("cost");
    await deleteProjectCost(db, "other", cost.cost.id, A);
    await deleteProjectCost(db, p.id, cost.cost.id, A);
    expect(await summary(db)).toEqual(["add|סלון · עלות: צבע · ₪50|", "delete|סלון · עלות: צבע · ₪50|"]);
  });

  it("logs nothing for items and costs whose project is gone", async () => {
    const db = createMemoryDb();
    const p = await newProject(db);
    const task = await addProjectItem(db, p.id, "task", { text: "לצבוע" }, T0, A);
    const buy = await addProjectItem(db, p.id, "buy", { text: "צבע" }, T0, A);
    const cost = await addProjectCost(db, p.id, { text: "צבע", amount: "50" }, T0, A);
    if (!task.ok || !buy.ok || !cost.ok) throw new Error("setup");
    await db.repo("projects").delete(p.id);
    const before = (await events(db)).length;
    await setItemDone(db, p.id, task.item.id, true, A);
    await deleteProjectItem(db, p.id, buy.item.id, A);
    await deleteProjectCost(db, p.id, cost.cost.id, A);
    expect(await events(db)).toHaveLength(before);
  });

  it("does not add events for an unknown project", async () => {
    const db = createMemoryDb();
    expect((await addProjectItem(db, "nope", "task", { text: "x" }, T0, A)).ok).toBe(false);
    expect(await events(db)).toHaveLength(0);
  });
});

describe("photo events", () => {
  const jpeg = { stage: "רעיון", type: "image/jpeg", bytes: new Uint8Array(3).fill(1) };

  it("records add and remove, but not when a whole project goes", async () => {
    const db = createMemoryDb();
    const store = createMemoryPhotoStore();
    const p = await newProject(db);
    const a = await addProjectPhoto(db, store, p.id, jpeg, T0, A);
    await addProjectPhoto(db, store, p.id, jpeg, T0, A);
    if (!a.ok) throw new Error("photo");
    await deleteProjectPhoto(db, store, p.id, a.photo.id, A);
    await deleteProjectPhoto(db, store, "other", a.photo.id, A);
    expect(await summary(db)).toEqual(["add|סלון|", "add|סלון · תמונה (רעיון)|", "add|סלון · תמונה (רעיון)|", "delete|סלון · תמונה (רעיון)|"]);
    await deleteAllProjectPhotos(db, store, p.id);
    expect(await listProjectPhotos(db, p.id)).toHaveLength(0);
    expect(await events(db)).toHaveLength(4);
  });

  it("logs nothing for a rejected photo, or when the project is gone", async () => {
    const db = createMemoryDb();
    const store = createMemoryPhotoStore();
    const p = await newProject(db, "סלון", "רעיון", "");
    expect((await addProjectPhoto(db, store, p.id, { ...jpeg, type: "image/png" }, T0, A)).ok).toBe(false);
    const ok = await addProjectPhoto(db, store, p.id, jpeg, T0, A);
    if (!ok.ok) throw new Error("photo");
    await db.repo("projects").delete(p.id);
    await deleteProjectPhoto(db, store, p.id, ok.photo.id, A);
    expect(await events(db)).toHaveLength(1);
  });
});

describe("history and full list", () => {
  it("shows project events under the פרויקטים section filter", async () => {
    const db = createMemoryDb();
    const p = await newProject(db);
    await updateProject(db, p.id, { name: "סלון", status: "בעבודה" }, new Date("2026-12-05T10:05:00Z"), A);
    const view = await loadHistory(db, { section: "projects" }, "", T0);
    const rows = view.days.flatMap((d) => d.rows);
    expect(rows.map((r) => r.what)).toEqual(["שינוי שלב", "הוספה"]);
    expect(rows[0].changes).toEqual(["שלב: רעיון ← בעבודה"]);
    expect(rows[0].section).toBe("פרויקטים");
  });

  it("lists live and deleted projects with stage and dates, and filters", async () => {
    const db = createMemoryDb();
    const keep = await newProject(db, "סלון", "בעבודה");
    await newProject(db, "אמבטיה", "רעיון");
    await newProject(db, "ארון", "בעבודה");
    const gone = await newProject(db, "מרפסת", "בעבודה");
    await deleteProject(db, gone.id, A, new Date("2026-12-06T10:00:00Z"));
    // An older deleted copy of the same id is ignored; a delete without snapshot too.
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "projects", action: "delete", entityId: gone.id, label: "ישן", changes: [], snapshot: { stage: "רעיון", created: "2026-01-01", since: "" }, actor: A, source: "ידני", at: "2026-01-02T00:00:00.000Z",
    });
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "projects", action: "delete", entityId: "x", label: "בלי תמונה", changes: [], actor: A, source: "ידני", at: "2026-01-02T00:00:00.000Z",
    });
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "projects", action: "delete", entityId: "old", label: "בלי שלב", changes: [], snapshot: { stage: "הושלם", created: "2026-01-01", since: "" }, actor: A, source: "ידני", at: "2026-01-03T00:00:00.000Z",
    });

    const all = await loadAllProjects(db);
    expect(all.rows.map((r) => r.name)).toEqual(["ארון", "סלון", "אמבטיה", "בלי שלב", "מרפסת"]);
    expect(all.rows[1]).toEqual({ id: keep.id, name: "סלון", stage: "בעבודה", dates: "נוצר 05/12/2026 · בשלב הזה מ־05/12/2026", removed: false });
    expect(all.rows[3].dates).toBe("נוצר 01/01/2026");
    expect(all.rows[4]).toMatchObject({ removed: true, stage: "בעבודה" });
    expect(all.count).toBe(5);

    expect((await loadAllProjects(db, { status: "removed" })).rows.map((r) => r.name)).toEqual(["בלי שלב", "מרפסת"]);
    expect((await loadAllProjects(db, { status: "active", stage: "רעיון" })).rows.map((r) => r.name)).toEqual(["אמבטיה"]);
    expect((await loadAllProjects(db, { q: " מרפ " })).rows).toHaveLength(1);
    expect((await loadAllProjects(db, { stage: "bad", status: "bad" })).filter).toEqual({ q: "", stage: "", status: "" });
  });
});

describe("never throws", () => {
  it("a broken log does not fail the project action", async () => {
    const db = createMemoryDb();
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken: Db = { ...db, repo: ((name: string) => {
      if (name === COLLECTION) throw new Error("down");
      return db.repo(name);
    }) as Db["repo"] };
    const r = await addProject(broken, { name: "סלון", status: "רעיון" }, T0, A);
    expect(r.ok).toBe(true);
    spy.mockRestore();
  });
});
