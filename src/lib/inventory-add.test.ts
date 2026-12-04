import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/inventory";
import { addAnotherUrl, addedName, FALLBACK_PLACE, suggestPlace } from "./inventory-add";

describe("suggestPlace", () => {
  it("follows the category", () => {
    expect(suggestPlace("מוצרי חלב וביצים", null)).toBe("מקרר");
    expect(suggestPlace("יבשים (אורז, פסטה, קטניות)", "מקרר")).toBe("מזווה");
    expect(suggestPlace("קפואים", null)).toBe("מקפיא");
    expect(suggestPlace("ניקיון", null)).toBe("ניקיון");
    expect(suggestPlace("היגיינה", null)).toBe("אמבטיה");
  });

  it("falls back to the last place for a category without one", () => {
    expect(suggestPlace("אחר", "מקפיא")).toBe("מקפיא");
    expect(suggestPlace("", "מקרר")).toBe("מקרר");
  });

  it("ignores an unknown last place and ends at the pantry", () => {
    expect(suggestPlace("אחר", "מרתף")).toBe(FALLBACK_PLACE);
    expect(suggestPlace("", null)).toBe(FALLBACK_PLACE);
    expect(suggestPlace("", undefined)).toBe(FALLBACK_PLACE);
  });

  it("always gives a place for every category", () => {
    for (const c of CATEGORIES) expect(suggestPlace(c, null)).toBeTruthy();
  });
});

describe("addAnotherUrl", () => {
  it("opens a fresh form and names what was added", () => {
    expect(addAnotherUrl(" חלב ", new Date(5))).toBe(`/inventory/new?added=${encodeURIComponent("חלב")}&t=5`);
  });
});

describe("addedName", () => {
  it("reads a string, the first of a list, or nothing", () => {
    expect(addedName("חלב")).toBe("חלב");
    expect(addedName(["חלב", "x"])).toBe("חלב");
    expect(addedName(undefined)).toBe("");
    expect(addedName(5)).toBe("");
  });

  it("cuts long names", () => {
    expect(addedName("abcdef", 3)).toBe("abc");
  });
});
