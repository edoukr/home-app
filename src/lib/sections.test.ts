import { describe, expect, it } from "vitest";
import { SECTIONS, findSection } from "./sections";

describe("sections", () => {
  it("has unique slugs", () => {
    const slugs = SECTIONS.map((s) => s.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it("finds by slug", () => {
    expect(findSection("expenses")?.title).toBe("הוצאות");
  });

  it("has a to-do list in the three placeholder sections only", () => {
    expect(SECTIONS.filter((s) => s.todo).map((s) => s.slug)).toEqual(["inventory", "projects", "smart-home"]);
  });

  it("returns undefined for unknown slug", () => {
    expect(findSection("nope")).toBeUndefined();
  });
});
