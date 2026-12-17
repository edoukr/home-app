import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { createMemoryPhotoStore } from "./photo-store";
import { addProjectPhoto, deleteProjectPhoto } from "./project-photos";
import {
  addProject,
  addProjectCost,
  addProjectItem,
  buyProjectItem,
  deleteProjectCost,
  deleteProjectItem,
  getProject,
  lastActivity,
  listProjectCosts,
  listProjectItems,
  loadProjectSummaries,
  projectVersion,
  restoreProjectCost,
  restoreProjectItem,
  setItemDone,
  sortByActivity,
  touchProject,
  updateProject,
  updateProjectItem,
  type Project,
} from "./projects";

const at = (day: number, min = 0) => new Date(Date.UTC(2026, 11, day, 8, min));
const iso = (day: number, min = 0) => at(day, min).toISOString();

const project = (id: string, o: Partial<Project> = {}): Project => ({
  id,
  name: "סלון",
  status: "בעבודה",
  note: "",
  stageDates: {},
  budget: null,
  createdAt: iso(1),
  ...o,
});

describe("lastActivity", () => {
  it("is the newest of the project's own times, its items and its costs", () => {
    const p = project("1", { createdAt: iso(1), updatedAt: iso(2) });
    expect(lastActivity({ createdAt: iso(1) })).toBe(iso(1));
    expect(lastActivity(p)).toBe(iso(2));
    expect(lastActivity(p, [{ createdAt: iso(3) }])).toBe(iso(3));
    expect(lastActivity(p, [], [{ createdAt: iso(4) }])).toBe(iso(4));
    expect(lastActivity({ ...p, activityAt: iso(9) }, [{ createdAt: iso(3) }], [{ createdAt: iso(4) }])).toBe(iso(9));
  });
});

describe("sortByActivity", () => {
  const e = (id: string, name: string, status: Project["status"], activity: string) => ({
    project: project(id, { name, status }),
    activity,
  });

  it("puts בעבודה newest first; ties, ideas and done stay by name", () => {
    const sorted = sortByActivity([
      e("1", "א", "בעבודה", iso(1)),
      e("2", "ב", "בעבודה", iso(9)),
      e("3", "ג", "בעבודה", iso(5)),
      e("4", "ד", "בעבודה", iso(5)),
      e("5", "ז", "רעיון", iso(20)),
      e("6", "ה", "רעיון", iso(30)),
      e("7", "ו", "הושלם", iso(40)),
    ]);
    expect(sorted.map((x) => x.project.id)).toEqual(["2", "3", "4", "1", "6", "5", "7"]);
  });
});

describe("the list moves a project up when it is touched", () => {
  async function setup() {
    const db = createMemoryDb();
    const ids: string[] = [];
    for (const [i, name] of ["א", "ב", "ג", "ד", "ה"].entries()) {
      const r = await addProject(db, { name, status: "בעבודה" }, at(1, i));
      if (!r.ok) throw new Error("expected ok");
      ids.push(r.project.id);
    }
    const first = async () => (await loadProjectSummaries(db)).active[0].project.name;
    return { db, ids, first };
  }

  it("starts with the newest project, then follows every kind of activity", async () => {
    const { db, ids, first } = await setup();
    expect((await loadProjectSummaries(db)).active.map((s) => s.project.name)).toEqual(["ה", "ד", "ג", "ב", "א"]);

    const task = await addProjectItem(db, ids[0], "task", { text: "x" }, at(2));
    if (!task.ok) throw new Error("expected ok");
    expect(await first()).toBe("א");

    const buy = await addProjectItem(db, ids[1], "buy", { text: "צבע", price: "40" }, at(3));
    if (!buy.ok) throw new Error("expected ok");
    expect(await first()).toBe("ב");

    await setItemDone(db, ids[0], task.item.id, true, "", at(4));
    expect(await first()).toBe("א");

    await updateProjectItem(db, ids[1], buy.item.id, { text: "צבע לבן", price: "40" }, "", at(5));
    expect(await first()).toBe("ב");

    expect(await buyProjectItem(db, ids[2], (await addBuy(db, ids[2])).id, "10", "", at(6))).toEqual({ ok: true });
    expect(await first()).toBe("ג");

    await addProjectCost(db, ids[3], { text: "פועל", amount: "100" }, at(7));
    expect(await first()).toBe("ד");

    await updateProject(db, ids[4], { name: "ה", status: "בעבודה", note: "n" }, at(8));
    expect(await first()).toBe("ה");

    const photo = await addProjectPhoto(
      db,
      createMemoryPhotoStore(),
      ids[0],
      { stage: "בעבודה", type: "image/jpeg", bytes: new Uint8Array([1, 2, 3]) },
      at(9),
    );
    expect(photo.ok).toBe(true);
    expect(await first()).toBe("א");
  });

  it("counts deletes and restores, and does not change the edit-form version", async () => {
    const { db, ids, first } = await setup();
    const before = (await getProject(db, ids[0])) as Project;
    const task = await addProjectItem(db, ids[0], "task", { text: "x" }, at(2));
    const cost = await addProjectCost(db, ids[0], { text: "y", amount: "5" }, at(2));
    if (!task.ok || !cost.ok) throw new Error("expected ok");
    const afterAdd = (await getProject(db, ids[0])) as Project;
    expect(projectVersion(afterAdd)).toBe(projectVersion(before));
    expect(afterAdd.activityAt).toBe(iso(2));

    const [stored] = await listProjectItems(db, ids[0]);
    const [storedCost] = await listProjectCosts(db, ids[0]);
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      await touchProject(db, ids[1], at(3));
      expect(await first()).toBe("ב");

      vi.setSystemTime(at(4));
      await deleteProjectItem(db, ids[0], stored.id);
      expect(await first()).toBe("א");
      await touchProject(db, ids[1], at(5));
      expect(await first()).toBe("ב");
      vi.setSystemTime(at(6));
      await deleteProjectCost(db, ids[0], storedCost.id);
      expect(await first()).toBe("א");

      vi.setSystemTime(at(7));
      expect(await restoreProjectItem(db, ids[2], stored)).toBe(true);
      expect(await first()).toBe("ג");
      vi.setSystemTime(at(8));
      expect(await restoreProjectCost(db, ids[3], storedCost)).toBe(true);
      expect(await first()).toBe("ד");
    } finally {
      vi.useRealTimers();
    }
  });

  it("a deleted photo touches the project", async () => {
    const { db, ids, first } = await setup();
    const store = createMemoryPhotoStore();
    const added = await addProjectPhoto(db, store, ids[0], { stage: "בעבודה", type: "image/jpeg", bytes: new Uint8Array([1]) }, at(2));
    if (!added.ok) throw new Error("expected ok");
    await touchProject(db, ids[1], at(3));
    expect(await first()).toBe("ב");
    await deleteProjectPhoto(db, store, ids[0], added.photo.id);
    expect(await first()).toBe("א");
  });
});

async function addBuy(db: ReturnType<typeof createMemoryDb>, projectId: string) {
  const r = await addProjectItem(db, projectId, "buy", { text: "ברגים", price: "10" }, at(1, 30));
  if (!r.ok) throw new Error("expected ok");
  return r.item;
}
