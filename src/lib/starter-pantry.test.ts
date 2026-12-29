import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, CATEGORIES, isCategory, isPlace, listItems } from "@/lib/inventory";
import { listUses } from "@/lib/inventory-usage";
import { isUnit } from "@/lib/units";
import { addStarterItems, starterInPantry, STARTER_IN_PANTRY, starterButtonText, starterGroups, starterPlace, starterResultText, starterStateText, STARTER_ITEMS } from "./starter-pantry";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("starter data", () => {
  it("has about 40 valid, unique basics", () => {
    expect(STARTER_ITEMS.length).toBeGreaterThanOrEqual(38);
    expect(STARTER_ITEMS.length).toBeLessThanOrEqual(42);
    expect(new Set(STARTER_ITEMS.map((i) => i.name)).size).toBe(STARTER_ITEMS.length);
    for (const i of STARTER_ITEMS) {
      expect(isCategory(i.category)).toBe(true);
      expect(isUnit(i.unit)).toBe(true);
      expect(isPlace(starterPlace(i))).toBe(true);
    }
  });

  it("groups by category in shopping order, without empty groups", () => {
    const groups = starterGroups();
    const order = groups.map((g) => CATEGORIES.indexOf(g.category));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(groups.every((g) => g.items.length > 0)).toBe(true);
    expect(groups.flatMap((g) => g.items)).toHaveLength(STARTER_ITEMS.length);
  });

  it("takes the place from the category", () => {
    expect(starterPlace({ name: "חלב", category: "מוצרי חלב וביצים", unit: "יח׳" })).toBe("מקרר");
  });
});

describe("addStarterItems", () => {
  it("adds the ticked ones, empty and wanted", async () => {
    const db = getDb();
    const result = await addStarterItems(db, ["חלב", "ביצים", "חלב", "לא קיים"], ["ביצים"], new Date(), "דנה", "a@b.c");
    expect(result).toEqual({ added: 2, skipped: 0 });
    const items = await listItems(db);
    expect(items.map((i) => i.name).sort()).toEqual(["ביצים", "חלב"]);
    const milk = items.find((i) => i.name === "חלב")!;
    const eggs = items.find((i) => i.name === "ביצים")!;
    expect(eggs).toMatchObject({ counted: false, state: "out" });
    expect(await listUses(db, eggs.id)).toEqual([]);
    expect(milk).toMatchObject({ counted: false, state: "have", place: "מקרר", category: "מוצרי חלב וביצים", addedBy: "דנה" });
  });

  it("skips names already in the pantry", async () => {
    const db = getDb();
    await addItem(db, { name: " חלב ", place: "מקרר", category: "אחר", amount: "2", unit: "יח׳", want: "1", counted: "yes" });
    const result = await addStarterItems(db, ["חלב", "לחם"]);
    expect(result).toEqual({ added: 1, skipped: 1 });
    expect(await listItems(db)).toHaveLength(2);
  });

  it("adds nothing for an empty selection", async () => {
    expect(await addStarterItems(getDb(), [])).toEqual({ added: 0, skipped: 0 });
  });
});

describe("texts", () => {
  it("says what was added", () => {
    expect(starterResultText({ added: 0, skipped: 0 })).toBe("לא נוספו פריטים");
    expect(starterResultText({ added: 1, skipped: 0 })).toBe("נוסף פריט אחד");
    expect(starterResultText({ added: 5, skipped: 2 })).toBe("נוספו 5 פריטים (2 כבר במלאי)");
  });

  it("labels the have/missing switch", () => {
    expect(starterStateText(false)).toBe("יש לנו");
    expect(starterStateText(true)).toBe("חסר");
  });

  it("labels the button", () => {
    expect(starterButtonText(0)).toBe("בחרו פריטים");
    expect(starterButtonText(1)).toBe("הוספת פריט אחד");
    expect(starterButtonText(3)).toBe("הוספת 3 פריטים");
  });
});

describe("starterInPantry", () => {
  it("lists the basics already in the pantry, matched by normalized name", async () => {
    const db = getDb();
    expect(await starterInPantry(db)).toEqual([]);
    await addItem(db, { name: "  חלב ", place: "מקרר", category: "מוצרי חלב וביצים", amount: "", unit: "יח׳", want: "1", counted: "no" });
    await addStarterItems(db, ["קוטג׳"]);
    expect(await starterInPantry(db)).toEqual(["חלב", "קוטג׳"]);
  });
  it("labels and the all-in button", () => {
    expect(STARTER_IN_PANTRY).toBe("במלאי");
    expect(starterButtonText(0, true)).toBe("הכול כבר במלאי");
    expect(starterButtonText(2, false)).toBe("הוספת 2 פריטים");
  });
});
