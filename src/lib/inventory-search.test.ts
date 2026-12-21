import { describe, expect, it } from "vitest";
import { matchesSearch, normalizeSearch, sameName } from "./inventory-search";

describe("normalizeSearch", () => {
  it("drops niqqud, spaces and quotes, and lower-cases", () => {
    expect(normalizeSearch("חָלָב  תנובה")).toBe("חלבתנובה");
    expect(normalizeSearch(`ק"ג Milk`)).toBe("קגmilk");
  });
});

describe("matchesSearch", () => {
  it("matches everything when empty", () => {
    expect(matchesSearch("חלב", "")).toBe(true);
    expect(matchesSearch("חלב", "   ")).toBe(true);
  });
  it("matches part of the name, ignoring niqqud and spaces", () => {
    expect(matchesSearch("חלב 3%", "חלב")).toBe(true);
    expect(matchesSearch("חלב 3%", "חָלָב3")).toBe(true);
    expect(matchesSearch("אורז בסמטי", "חלב")).toBe(false);
  });
});

describe("sameName", () => {
  it.each([
    ["גבינה צהובה", "גבינה צהובה", true],
    ["גבינה צהובה", "  גבינה  צהובה ", true],
    ["חָלָב", "חלב", true],
    ["Milk", "milk", true],
    ["גבינה צהובה", "גבינה", false],
    ["גבינה", "גבינה צהובה", false],
    ["", "", false],
    ["   ", "", false],
  ])("%s vs %s -> %s", (a, b, want) => {
    expect(sameName(a, b)).toBe(want);
  });
});
