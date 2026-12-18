import { describe, expect, it } from "vitest";
import { CATEGORIES } from "./expenses";
import { buildCategoryHints, recentNotes, type Hint } from "./category-hints";

const TODAY = "2026-03-10";
const h = (category: string, date: string, note = ""): Hint => ({ category: category as Hint["category"], note, date });
const r = (hints: Hint[]) => recentNotes(hints, CATEGORIES, TODAY);

describe("recentNotes", () => {
  it("is empty without notes", () => {
    expect(r([])).toEqual([]);
    expect(r([h("מכולת", "2026-03-01", "  ")])).toEqual([]);
  });

  it("orders by use count, then by newest, and keeps at most 4", () => {
    const out = r([
      h("מכולת", "2026-03-01", "שופרסל"),
      h("מכולת", "2026-03-02", "שופרסל"),
      h("רכב", "2026-03-03", "דלק"),
      h("אוכל בחוץ", "2026-03-04", "פיצה"),
      h("בית", "2026-03-05", "ארנונה"),
      h("בית", "2026-03-06", "מים"),
    ]);
    expect(out.map((x) => x.note)).toEqual(["שופרסל", "מים", "ארנונה", "פיצה"]);
  });

  it("breaks a full tie by name", () => {
    const out = r([h("מכולת", "2026-03-01", "ב"), h("מכולת", "2026-03-01", "א")]);
    expect(out.map((x) => x.note)).toEqual(["א", "ב"]);
  });

  it("groups spellings of one note and uses the latest category and spelling", () => {
    const out = r([
      h("מכולת", "2026-03-01", "שופרסל"),
      h("בית", "2026-03-05", "  שופרסל  "),
      h("רכב", "2026-03-02", "Shufersal"),
      h("מכולת", "2026-03-03", "shufersal"),
    ]);
    expect(out).toEqual([
      { note: "שופרסל", category: "בית" },
      { note: "shufersal", category: "מכולת" },
    ]);
  });

  it("ignores old, future and unknown-category rows; day 60 counts", () => {
    expect(
      r([h("מכולת", "2026-01-08", "ישן"), h("מכולת", "2026-03-11", "עתידי"), h("???", "2026-03-01", "זר")]),
    ).toEqual([]);
    expect(r([h("מכולת", "2026-01-09", "גבול")])).toEqual([{ note: "גבול", category: "מכולת" }]);
  });

  it("keeps the newest category when rows come newest first", () => {
    expect(r([h("בית", "2026-03-05", "מים"), h("רכב", "2026-03-01", "מים")])).toEqual([
      { note: "מים", category: "בית" },
    ]);
  });

  it("is part of the hints", () => {
    expect(buildCategoryHints([h("מכולת", "2026-03-01", "שופרסל")], CATEGORIES, TODAY).recent).toEqual([
      { note: "שופרסל", category: "מכולת" },
    ]);
  });
});
