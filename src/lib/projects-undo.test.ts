import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  addProject,
  addProjectCost,
  addProjectItem,
  boughtCosts,
  deletedProjectName,
  deleteProject,
  deleteProjectCost,
  deleteProjectItem,
  listProjectCosts,
  listProjectItems,
  listProjects,
  purgeDeletedProjects,
  restoreProject,
  restoreProjectCost,
  restoreProjectItem,
  setItemDone,
  spentTotal,
  type ProjectItem,
} from "./projects";

const T0 = new Date("2026-12-05T10:00:00Z");
const A = "a@x.com";

async function setup() {
  const db = createMemoryDb();
  const added = await addProject(db, { name: "סלון", status: "בעבודה" }, T0);
  if (!added.ok) throw new Error("project");
  return { db, id: added.project.id };
}

const buy = (o: Partial<ProjectItem>): ProjectItem => ({
  id: "i",
  projectId: "p",
  kind: "buy",
  text: "מדף",
  price: 18000,
  storeId: "",
  done: true,
  checked: false,
  createdAt: "x",
  ...o,
});

describe("spent counts bought items", () => {
  it("only ticked to-buy items with a price", () => {
    const list = [
      buy({ id: "1" }),
      buy({ id: "2", done: false }),
      buy({ id: "3", price: null }),
      buy({ id: "4", kind: "task" }),
    ];
    expect(boughtCosts(list)).toEqual([{ id: "1", text: "מדף", amount: 18000 }]);
    expect(spentTotal([{ amount: 500 }], list)).toBe(18500);
    expect(spentTotal([], [])).toBe(0);
  });

  it("untick takes it out again", async () => {
    const { db, id } = await setup();
    const r = await addProjectItem(db, id, "buy", { text: "מדף", price: "180" });
    if (!r.ok) throw new Error("item");
    await setItemDone(db, id, r.item.id, true);
    expect(spentTotal([], await listProjectItems(db, id))).toBe(18000);
    await setItemDone(db, id, r.item.id, false);
    expect(spentTotal([], await listProjectItems(db, id))).toBe(0);
  });
});

describe("delete and restore items and costs", () => {
  it("returns what was deleted and puts it back with the same id and state", async () => {
    const { db, id } = await setup();
    const r = await addProjectItem(db, id, "buy", { text: "מדף", price: "180" }, T0);
    if (!r.ok) throw new Error("item");
    await setItemDone(db, id, r.item.id, true);
    const gone = await deleteProjectItem(db, id, r.item.id, A);
    expect(gone).toMatchObject({ id: r.item.id, text: "מדף", price: 18000, done: true });
    expect(await listProjectItems(db, id)).toEqual([]);
    expect(await deleteProjectItem(db, id, r.item.id)).toBeUndefined();
    expect(await restoreProjectItem(db, id, gone, A)).toBe(true);
    expect(await listProjectItems(db, id)).toEqual([expect.objectContaining({ id: r.item.id, done: true, price: 18000, createdAt: T0.toISOString() })]);
  });

  it("restores a cost", async () => {
    const { db, id } = await setup();
    const r = await addProjectCost(db, id, { text: "שיש", amount: "2000" }, T0);
    if (!r.ok) throw new Error("cost");
    const gone = await deleteProjectCost(db, id, r.cost.id, A);
    expect(await listProjectCosts(db, id)).toEqual([]);
    expect(await deleteProjectCost(db, id, r.cost.id)).toBeUndefined();
    expect(await restoreProjectCost(db, id, gone, A)).toBe(true);
    expect(await listProjectCosts(db, id)).toEqual([expect.objectContaining({ id: r.cost.id, amount: 200000, projectId: id })]);
  });

  it("refuses bad data and unknown projects", async () => {
    const { db, id } = await setup();
    const good = { id: "x", text: "t", price: null, createdAt: "c", kind: "task" };
    expect(await restoreProjectItem(db, id, null)).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, id: "" })).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, text: 1 })).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, createdAt: 1 })).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, kind: "x" })).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, kind: "buy", price: 1.5 })).toBe(false);
    expect(await restoreProjectItem(db, id, { ...good, kind: "buy", price: "5" })).toBe(false);
    expect(await restoreProjectItem(db, "nope", good)).toBe(false);
    expect(await listProjectItems(db, id)).toEqual([]);
    // A task never keeps a price; defaults fill the optional fields.
    expect(await restoreProjectItem(db, id, { ...good, price: 5 })).toBe(true);
    expect(await listProjectItems(db, id)).toEqual([expect.objectContaining({ price: null, storeId: "", done: false, checked: false })]);
    expect(await restoreProjectItem(db, id, { ...good, id: "y", kind: "buy", price: 500, storeId: "s", done: true, checked: true })).toBe(true);
    expect((await listProjectItems(db, id)).find((i) => i.id === "y")).toMatchObject({ price: 500, storeId: "s", done: true, checked: true });

    const cost = { id: "c", text: "t", amount: 5, createdAt: "c" };
    expect(await restoreProjectCost(db, id, null)).toBe(false);
    expect(await restoreProjectCost(db, id, { ...cost, id: "" })).toBe(false);
    expect(await restoreProjectCost(db, id, { ...cost, text: 1 })).toBe(false);
    expect(await restoreProjectCost(db, id, { ...cost, createdAt: 1 })).toBe(false);
    expect(await restoreProjectCost(db, id, { ...cost, amount: "5" })).toBe(false);
    expect(await restoreProjectCost(db, id, { ...cost, amount: 1.5 })).toBe(false);
    expect(await restoreProjectCost(db, "nope", cost)).toBe(false);
    expect(await listProjectCosts(db, id)).toEqual([]);
  });
});

describe("project soft delete", () => {
  it("hides the project, restore brings back everything", async () => {
    const { db, id } = await setup();
    await addProjectItem(db, id, "task", { text: "לצבוע" });
    await addProjectCost(db, id, { text: "צבע", amount: "50" });
    expect(await deleteProject(db, id, A, T0)).toEqual([]);
    expect(await listProjects(db)).toEqual([]);
    expect(await deletedProjectName(db, id)).toBe("סלון");
    expect(await restoreProject(db, id, A, T0)).toBe(true);
    expect((await listProjects(db)).map((p) => p.name)).toEqual(["סלון"]);
    expect(await listProjectItems(db, id)).toHaveLength(1);
    expect(await listProjectCosts(db, id)).toHaveLength(1);
    expect(await deletedProjectName(db, id)).toBeUndefined();
  });

  it("restore does nothing for a live or unknown project", async () => {
    const { db, id } = await setup();
    expect(await restoreProject(db, id)).toBe(false);
    expect(await restoreProject(db, "nope")).toBe(false);
    expect(await deletedProjectName(db, "nope")).toBeUndefined();
  });

  it("purges only projects deleted more than a week ago and returns their ids", async () => {
    const { db, id } = await setup();
    const other = await addProject(db, { name: "מטבח", status: "רעיון" }, T0);
    if (!other.ok) throw new Error("project");
    await addProjectItem(db, id, "task", { text: "x" });
    await addProjectCost(db, id, { text: "צבע", amount: "50" });
    await deleteProject(db, id, "", T0);
    await deleteProject(db, other.project.id, "", new Date("2026-12-10T10:00:00Z"));
    expect(await purgeDeletedProjects(db, new Date("2026-12-13T10:00:00Z"))).toEqual([id]);
    expect(await listProjectItems(db, id)).toEqual([]);
    expect(await listProjectCosts(db, id)).toEqual([]);
    expect(await deletedProjectName(db, id)).toBeUndefined();
    expect(await deletedProjectName(db, other.project.id)).toBe("מטבח");
    // A later delete reports the older project as purged.
    expect(await deleteProject(db, "nope", "", new Date("2026-12-20T10:00:00Z"))).toEqual([other.project.id]);
  });
});
