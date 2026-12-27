import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { CATEGORIES, type Expense } from "./expenses";
import { buildCategoryHints, categoryForNote, categoryWhileTyping, loadHintExpenses, type Hint } from "./category-hints";

const TODAY = "2026-03-10";
const h = (category: string, date: string, note = ""): Hint => ({ category: category as Hint["category"], note, date });

describe("buildCategoryHints", () => {
  it("preselects the default category without history", () => {
    const r = buildCategoryHints([], CATEGORIES, TODAY);
    expect(r.ordered).toEqual([...CATEGORIES]);
    expect(r.preselect).toBe("מכולת");
    expect(r.notes).toEqual([]);
  });

  it("puts the 3 most used (last 30 days) first", () => {
    const r = buildCategoryHints(
      [
        h("רכב", "2026-03-01"),
        h("מכולת", "2026-03-02"),
        h("מכולת", "2026-03-03"),
        h("מכולת", "2026-03-04"),
        h("אוכל בחוץ", "2026-03-05"),
        h("אוכל בחוץ", "2026-03-06"),
        h("בית", "2026-03-07"),
        h("בריאות", "2026-01-01"), // too old
        h("???", "2026-03-08"), // unknown category
      ],
      CATEGORIES,
      TODAY,
    );
    expect(r.preselect).toBe("מכולת");
    expect(r.ordered.slice(0, 3)).toEqual(["מכולת", "אוכל בחוץ", "בית"]);
    expect(r.ordered).toHaveLength(CATEGORIES.length);
    expect(new Set(r.ordered).size).toBe(CATEGORIES.length);
  });

  it("breaks ties by the most recent use", () => {
    const a = buildCategoryHints([h("רכב", "2026-03-01"), h("בית", "2026-03-05")], CATEGORIES, TODAY);
    expect(a.ordered.slice(0, 2)).toEqual(["בית", "רכב"]);
    const b = buildCategoryHints([h("בית", "2026-03-05"), h("רכב", "2026-03-01")], CATEGORIES, TODAY);
    expect(b.ordered.slice(0, 2)).toEqual(["בית", "רכב"]);
    const c = buildCategoryHints([h("בית", "2026-03-05"), h("רכב", "2026-03-05")], CATEGORIES, TODAY);
    expect(c.ordered).toHaveLength(CATEGORIES.length);
  });

  it("keeps notes newest first and skips empty ones", () => {
    const r = buildCategoryHints(
      [h("מכולת", "2026-03-01", "שופרסל"), h("רכב", "2026-03-05", "דלק"), h("בית", "2026-03-06", "  "), h("בית", "2026-03-05", "x")],
      CATEGORIES,
      TODAY,
    );
    expect(r.notes.map((n) => n.note)).toEqual(["דלק", "x", "שופרסל"]);
  });
});

describe("categoryForNote", () => {
  const notes = [
    { note: "שופרסל דיל", category: "מכולת" },
    { note: "שופרסל", category: "אחר" },
    { note: "דלק", category: "רכב" },
  ];
  it("matches exactly, ignoring case and spaces", () => {
    expect(categoryForNote("  שופרסל ", notes)).toBe("אחר");
  });
  it("matches a prefix, newest first", () => {
    expect(categoryForNote("שופר", notes)).toBe("מכולת");
  });
  describe("hyphenated and multi-word notes", () => {
    const past = [
      { note: "סופר-פארם", category: "בריאות" },
      { note: "רמי לוי", category: "מכולת" },
      { note: "Super-Pharm", category: "בריאות" },
    ];
    it.each([
      ["סופר", undefined],
      ["סופר ", undefined],
      ["סופ", "בריאות"],
      ["סופר-", "בריאות"],
      ["סופר-פ", "בריאות"],
      ["סופר-פארם", "בריאות"],
      ["סופר - פארם", undefined],
      ["רמי", "מכולת"],
      ["רמי ", "מכולת"],
      ["רמי ל", "מכולת"],
      ["super", undefined],
      ["Super-", "בריאות"],
      ["SUPER-PHARM", "בריאות"],
    ])("typed %j -> %s", (typed, want) => {
      expect(categoryForNote(typed, past)).toBe(want);
    });
    it("skips the hyphenated note and finds an older plain match", () => {
      expect(categoryForNote("סופר", [...past, { note: "סופר", category: "מכולת" }])).toBe("מכולת");
      expect(categoryForNote("סופר", [...past, { note: "סופר חדש", category: "מכולת" }])).toBe("מכולת");
    });
  });
  it("ignores short or unknown text", () => {
    expect(categoryForNote("ש", notes)).toBeUndefined();
    expect(categoryForNote("", notes)).toBeUndefined();
    expect(categoryForNote("פיצה", notes)).toBeUndefined();
  });
});

describe("categoryWhileTyping", () => {
  const notes = [{ note: "דלק", category: "רכב" }];
  it.each([
    ["דל", "רכב"],
    ["דלק", "רכב"],
    ["דלי", "מכולת"],
    ["x", "מכולת"],
    ["", "מכולת"],
  ])("note %j -> %s", (typed, want) => {
    expect(categoryWhileTyping(typed, notes, "מכולת")).toBe(want);
  });
});

describe("loadHintExpenses", () => {
  it("returns only the last 90 days", async () => {
    const db = createMemoryDb();
    const repo = db.repo<Expense>("expenses");
    const base = { amount: 100, paidBy: "a", createdAt: "x" };
    await repo.create({ ...base, category: "רכב", note: "ישן", date: "2025-01-01" });
    await repo.create({ ...base, category: "מכולת", note: "חדש", date: "2026-03-01" });
    expect(await loadHintExpenses(db, TODAY)).toEqual([{ category: "מכולת", note: "חדש", date: "2026-03-01" }]);
  });
});
