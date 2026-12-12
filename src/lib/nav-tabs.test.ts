import { describe, expect, it } from "vitest";
import { NAV_TABS, activeTab } from "./nav";

describe("bottom bar", () => {
  it("has home and the 4 rooms in order", () => {
    expect(NAV_TABS.map((t) => [t.label, t.href])).toEqual([
      ["בית", "/"],
      ["מטבח", "/inventory"],
      ["משרד", "/expenses"],
      ["שירות", "/chores"],
      ["בית חכם", "/smart-home"],
    ]);
  });
  it("highlights home only on /", () => {
    expect(activeTab("/")).toBe("/");
    expect(activeTab("/?x=1")).toBe("/");
  });
  it("matches rooms by prefix", () => {
    expect(activeTab("/inventory")).toBe("/inventory");
    expect(activeTab("/inventory/shopping")).toBe("/inventory");
    expect(activeTab("/meals")).toBe("/inventory");
    expect(activeTab("/meals/m1")).toBe("/inventory");
    expect(activeTab("/expenses/budgets?from=%2F")).toBe("/expenses");
    expect(activeTab("/projects")).toBe("/chores");
    expect(activeTab("/projects/p1/")).toBe("/chores");
    expect(activeTab("/house-book")).toBe("/chores");
    expect(activeTab("/chores/all")).toBe("/chores");
    expect(activeTab("/smart-home")).toBe("/smart-home");
  });
  it("does not match lookalike prefixes", () => {
    expect(activeTab("/inventoryx")).toBeNull();
    expect(activeTab("/projectsfoo/1")).toBeNull();
  });
  it("highlights nothing on settings or unknown pages", () => {
    expect(activeTab("/settings")).toBeNull();
    expect(activeTab("/settings/stores")).toBeNull();
    expect(activeTab("/nope")).toBeNull();
  });
});
