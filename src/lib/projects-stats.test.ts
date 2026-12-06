import { describe, expect, it } from "vitest";
import type { Project, ProjectSummary } from "@/lib/projects";
import { completedYear, filterGroup, groupCounts, groupHref, groupOf, parseGroup } from "@/lib/projects-stats";

const now = new Date("2026-12-05T10:00:00Z");

function project(id: string, over: Partial<Project> = {}): Project {
  return { id, name: id, status: "רעיון", note: "", stageDates: {}, budget: null, createdAt: "2026-01-01T00:00:00Z", ...over };
}
const summary = (p: Project): ProjectSummary => ({
  project: p,
  counts: { openTasks: 0, toBuy: 0 },
  progress: { done: 0, total: 0 },
  next: undefined,
  planned: null,
  spent: 0,
});

describe("parseGroup", () => {
  it("accepts known groups only", () => {
    expect(parseGroup("done")).toBe("done");
    expect(parseGroup("x")).toBeUndefined();
    expect(parseGroup(undefined)).toBeUndefined();
  });
});

describe("completedYear", () => {
  it("uses the done date, then the last edit, then creation", () => {
    expect(completedYear(project("a", { stageDates: { הושלם: "2025-12-31" } }))).toBe("2025");
    expect(completedYear(project("a", { updatedAt: "2024-05-01T10:00:00Z" }))).toBe("2024");
    expect(completedYear(project("a"))).toBe("2026");
  });
  it("uses the Jerusalem year at New Year's", () => {
    expect(completedYear(project("a", { updatedAt: "2025-12-31T22:30:00Z" }))).toBe("2026");
  });
});

describe("groups", () => {
  const list = [
    project("a", { status: "בעבודה" }),
    project("b", { status: "רעיון" }),
    project("c", { status: "הושלם", stageDates: { הושלם: "2026-03-01" } }),
    project("d", { status: "הושלם", stageDates: { הושלם: "2025-03-01" } }),
  ];
  it("groups a project", () => {
    expect(groupOf(list[0], "2026")).toBe("active");
    expect(groupOf(list[1], "2026")).toBe("waiting");
    expect(groupOf(list[2], "2026")).toBe("done");
    expect(groupOf(list[3], "2026")).toBeUndefined();
  });
  it("counts per group, done only this year", () => {
    expect(groupCounts(list, now)).toEqual({ active: 1, waiting: 1, done: 1 });
    expect(groupCounts([], now)).toEqual({ active: 0, waiting: 0, done: 0 });
  });
  it("filters summaries", () => {
    const s = list.map(summary);
    expect(filterGroup(s, "done", now).map((x) => x.project.id)).toEqual(["c"]);
    expect(filterGroup(s, "waiting", now).map((x) => x.project.id)).toEqual(["b"]);
  });
  it("links a tile, and back to all when chosen", () => {
    expect(groupHref("done", undefined)).toBe("/projects?show=done");
    expect(groupHref("done", "active")).toBe("/projects?show=done");
    expect(groupHref("done", "done")).toBe("/projects");
  });
});
