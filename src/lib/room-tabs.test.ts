import { describe, expect, it } from "vitest";
import { ROOMS, leavesTabByReplace, tabAt, tabTarget } from "./room-tabs";

describe("leavesTabByReplace", () => {
  it("is true only between tab pages of the same room", () => {
    expect(leavesTabByReplace("/expenses/budgets", "/expenses")).toBe(true);
    expect(leavesTabByReplace("/expenses/budgets", "/")).toBe(false);
    expect(leavesTabByReplace("/expenses/budgets", "/inventory")).toBe(false);
    expect(leavesTabByReplace("/expenses/new", "/expenses")).toBe(false);
  });
});

const rows = (room: keyof typeof ROOMS) => ROOMS[room].tabs.map((t) => [t.label, t.href]);

describe("room tabs", () => {
  it("kitchen: מלאי, קניות, ארוחות", () => {
    expect(rows("kitchen")).toEqual([
      ["מלאי", "/inventory"],
      ["קניות", "/inventory/shopping"],
      ["ארוחות", "/meals"],
    ]);
  });

  it("office: החודש, מגמות, חשבונות, תקציב", () => {
    expect(ROOMS.office.title).toBe("משרד");
    expect(rows("office")).toEqual([
      ["החודש", "/expenses"],
      ["מגמות", "/expenses/trends"],
      ["חשבונות", "/expenses/bills"],
      ["תקציב", "/expenses/budgets"],
    ]);
  });

  it("service: היום, כל המטלות, פרויקטים, ספר הבית; there is no workshop", () => {
    expect(rows("service")).toEqual([
      ["היום", "/chores"],
      ["כל המטלות", "/chores/all"],
      ["פרויקטים", "/projects"],
      ["ספר הבית", "/house-book"],
    ]);
    expect(Object.keys(ROOMS)).not.toContain("workshop");
    expect(tabAt("/projects")).toEqual({ room: "service", tab: "projects" });
  });

  it("each room's paint matches its band", () => {
    expect(Object.values(ROOMS).map((r) => r.paint)).toEqual(["sage", "ochre", "rose"]);
  });

  it("first tab goes plain; siblings carry from=/ ; the budget form comes back to the office", () => {
    expect(tabTarget(ROOMS.office.tabs[0])).toBe("/expenses");
    expect(tabTarget(ROOMS.office.tabs[1])).toBe("/expenses/trends?from=%2F");
    expect(tabTarget(ROOMS.office.tabs[3])).toBe("/expenses/budgets?from=%2Fexpenses");
    expect(tabTarget(ROOMS.kitchen.tabs[1])).toBe("/inventory/shopping?from=%2F");
  });

  it("finds the room and tab of a page, ignoring the query and a trailing slash", () => {
    expect(tabAt("/expenses")).toEqual({ room: "office", tab: "month" });
    expect(tabAt("/expenses/trends?period=year")).toEqual({ room: "office", tab: "trends" });
    expect(tabAt("/house-book/")).toEqual({ room: "service", tab: "book" });
    expect(tabAt("/meals")).toEqual({ room: "kitchen", tab: "meals" });
    expect(tabAt("/expenses/new")).toBeNull();
    expect(tabAt("/")).toBeNull();
  });
});
