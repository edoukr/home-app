import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import { addProject, addProjectCost, addProjectItem, loadProjectSummaries, updateProject } from "./projects";

/** Wraps a Db and records every list() call. */
function counting(db: Db) {
  const calls: { collection: string; filtered: boolean }[] = [];
  const wrapped = {
    ...db,
    repo: (name: string) => {
      const repo = db.repo(name);
      return {
        ...repo,
        list: (options?: Parameters<typeof repo.list>[0]) => {
          calls.push({ collection: name, filtered: (options?.where?.length ?? 0) > 0 });
          return repo.list(options);
        },
      };
    },
  } as unknown as Db;
  return { wrapped, calls };
}

describe("loadProjectSummaries reads", () => {
  it("reads projects once, and items and costs only of open projects", async () => {
    const db = createMemoryDb();
    const a = await addProject(db, { name: "א", status: "בעבודה" });
    const b = await addProject(db, { name: "ב", status: "רעיון" });
    const c = await addProject(db, { name: "ג", status: "בעבודה" });
    if (!a.ok || !b.ok || !c.ok) throw new Error("expected ok");
    await addProjectItem(db, a.project.id, "task", { text: "x" });
    await addProjectItem(db, c.project.id, "buy", { text: "y", price: "50" });
    await addProjectCost(db, a.project.id, { text: "שכר", amount: "20" });
    await updateProject(db, b.project.id, { name: "ב", status: "הושלם", note: "" });
    await addProjectItem(db, b.project.id, "task", { text: "z" });
    await addProjectCost(db, b.project.id, { text: "ישן", amount: "99" });

    const { wrapped, calls } = counting(db);
    const s = await loadProjectSummaries(wrapped);

    expect(calls.filter((x) => x.collection === "projects")).toHaveLength(1);
    // Two open projects: one items read and one costs read each, all filtered. Nothing unfiltered.
    expect(calls.filter((x) => x.collection !== "projects")).toHaveLength(4);
    expect(calls.every((x) => x.collection === "projects" || x.filtered)).toBe(true);

    expect(s.all.map((p) => p.name).sort()).toEqual(["א", "ב", "ג"]);
    expect(s.active.find((x) => x.project.name === "א")).toMatchObject({ counts: { openTasks: 1, toBuy: 0 }, spent: 2000 });
    expect(s.active.find((x) => x.project.name === "ג")?.counts.toBuy).toBe(1);
    expect(s.done[0]).toMatchObject({ counts: { openTasks: 0, toBuy: 0 }, spent: 0, next: undefined });
  });

  it("works with no projects", async () => {
    const s = await loadProjectSummaries(createMemoryDb());
    expect(s).toEqual({ active: [], done: [], all: [] });
  });
});
