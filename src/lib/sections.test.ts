import { describe, expect, it } from "vitest";
import { SECTIONS, findSection } from "./sections";

describe("sections", () => {
  it("has unique slugs", () => {
    const slugs = SECTIONS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("is 4 rooms named like rooms, each with its own paint", () => {
    expect(SECTIONS.map((s) => [s.title, s.paint, s.href])).toEqual([
      ["משרד", "ochre", "/expenses"],
      ["מטבח", "sage", "/inventory"],
      ["שירות", "rose", "/chores"],
      ["בית חכם", "lilac", "/smart-home"],
    ]);
    expect(SECTIONS.map((s) => s.holds)).toEqual([
      "הוצאות · תקציב · חשבונות",
      "מלאי · קניות · ארוחות",
      "מטלות · פרויקטים · ספר הבית",
      "מכשירים · תרחישים",
    ]);
  });

  it("finds by slug", () => {
    expect(findSection("kitchen")?.title).toBe("מטבח");
  });

  it("has smart home on the plan and no workshop", () => {
    expect(findSection("smart-home")?.title).toBe("בית חכם");
    expect(findSection("workshop")).toBeUndefined();
  });

  it("returns undefined for unknown slug", () => {
    expect(findSection("nope")).toBeUndefined();
  });
});
