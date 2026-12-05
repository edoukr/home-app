import { describe, expect, it } from "vitest";
import type { Item } from "@/lib/inventory";
import { applyFilter, buildDashboard, filterHref, inStock, moreText, parseFilter } from "@/lib/inventory-dashboard";

const base: Item = {
  id: "x", name: "x", place: "מקרר", category: "אחר", amount: 2, unit: "יח׳", want: 1, counted: true, state: "have",
  needNow: false, hiddenUntil: null, storeId: "", store: "", price: null, note: "", checked: false, addedBy: "", createdAt: "2026-01-01T00:00:00.000Z",
};
const mk = (o: Partial<Item>): Item => ({ ...base, ...o });
const now = new Date("2026-12-05T10:00:00Z");

describe("inStock", () => {
  it("counts by amount or state", () => {
    expect(inStock(mk({ amount: 0 }))).toBe(false);
    expect(inStock(mk({ amount: 1 }))).toBe(true);
    expect(inStock(mk({ counted: false, state: "out" }))).toBe(false);
    expect(inStock(mk({ counted: false, state: "soon" }))).toBe(true);
  });
});

describe("buildDashboard", () => {
  it("is empty with nothing to show", () => {
    expect(buildDashboard([], {}, 3, now)).toEqual({ places: [], out: null, maybe: null });
  });

  it("counts places in order, lists names, and cuts at three", () => {
    const items = [
      mk({ id: "a", name: "חלב", place: "מקרר" }),
      mk({ id: "b", name: "אורז", place: "מזווה" }),
      mk({ id: "c", name: "גבינה", place: "מקרר" }),
      mk({ id: "d", name: "שמן", place: "מזווה", amount: 0 }),
      mk({ id: "e", name: "קמח", place: "מזווה", amount: 0 }),
      mk({ id: "f", name: "סוכר", place: "מזווה", amount: 0 }),
      mk({ id: "g", name: "מלח", place: "מזווה", amount: 0 }),
    ];
    const d = buildDashboard(items, {}, 3, now);
    expect(d.places).toEqual([{ place: "מזווה", count: 1 }, { place: "מקרר", count: 2 }]);
    expect(d.out).toEqual({ count: 4, names: ["שמן", "קמח", "סוכר"], more: 1 });
    expect(d.maybe).toBeNull();
  });

  it("lists suggestions", () => {
    const item = mk({ id: "a", name: "חלב", amount: 1, want: 1 });
    const d = buildDashboard([item], { a: 1 }, 3, now);
    expect(d.maybe).toEqual({ count: 1, names: ["חלב"], more: 0 });
  });
});

describe("filters", () => {
  const milk = mk({ id: "a", name: "חלב" });
  const rice = mk({ id: "b", name: "אורז", place: "מזווה", amount: 0 });
  it("parses", () => {
    expect(parseFilter("out", undefined)).toEqual({ kind: "out" });
    expect(parseFilter(undefined, "מקפיא")).toEqual({ kind: "place", place: "מקפיא" });
    expect(parseFilter(undefined, "nope")).toBeNull();
    expect(parseFilter(undefined, undefined)).toBeNull();
  });
  it("applies", () => {
    expect(applyFilter([milk, rice], null)).toEqual([milk, rice]);
    expect(applyFilter([milk, rice], { kind: "out" })).toEqual([rice]);
    expect(applyFilter([milk, rice], { kind: "place", place: "מקרר" })).toEqual([milk]);
    expect(applyFilter([milk, rice], { kind: "place", place: "מזווה" })).toEqual([]);
  });
  it("builds hrefs", () => {
    expect(filterHref(null)).toBe("/inventory");
    expect(filterHref({ kind: "out" })).toBe("/inventory?show=out");
    expect(filterHref({ kind: "place", place: "מקרר" })).toBe(`/inventory?place=${encodeURIComponent("מקרר")}`);
  });
  it("moreText", () => {
    expect(moreText(0)).toBe("");
    expect(moreText(2)).toBe("ועוד 2");
  });
});
