import { describe, expect, it } from "vitest";
import { SECTIONS, findSection } from "./sections";

describe("sections", () => {
  it("has unique slugs", () => {
    const slugs = SECTIONS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("is 4 rooms named like rooms, each with its own paint", () => {
    expect(SECTIONS.map((s) => [s.title, s.paint, s.href])).toEqual([
      ["חדר עבודה", "ochre", "/expenses"],
      ["מטבח", "sage", "/inventory"],
      ["סדנה", "sky", "/projects"],
      ["שירות", "rose", "/chores"],
    ]);
  });

  it("finds by slug", () => {
    expect(findSection("kitchen")?.title).toBe("מטבח");
  });

  it("keeps smart home out of the plan but findable", () => {
    expect(SECTIONS.some((s) => s.slug === "smart-home")).toBe(false);
    expect(findSection("smart-home")?.todo).toBe(true);
  });

  it("returns undefined for unknown slug", () => {
    expect(findSection("nope")).toBeUndefined();
  });
});
