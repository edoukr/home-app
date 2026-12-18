import { describe, expect, it } from "vitest";
import { CATEGORIES } from "@/lib/inventory";
import { getDb, resetDb } from "@/lib/db";
import { addItem, type Item } from "@/lib/inventory";
import { addAnotherUrl, addedName, duplicateOf, duplicateText, FALLBACK_PLACE, findDuplicate, normalizeName, savedItemText, savedItemUrl, suggestPlace } from "./inventory-add";

describe("duplicates", () => {
  const item = (id: string, name: string) => ({ id, name }) as Item;
  const items = [item("1", "חלב"), item("2", "Rice")];

  it("normalizes spaces and case", () => {
    expect(normalizeName("  חלב   תנובה ")).toBe("חלב תנובה");
    expect(normalizeName("RICE")).toBe("rice");
  });

  it("finds a match ignoring extra spaces", () => {
    expect(findDuplicate(items, " חלב ")?.id).toBe("1");
    expect(findDuplicate(items, "rice")?.id).toBe("2");
    expect(findDuplicate(items, "חלב", "1")).toBeUndefined();
  });

  it("finds nothing for a new or empty name", () => {
    expect(findDuplicate(items, "חלבה")).toBeUndefined();
    expect(findDuplicate(items, "   ")).toBeUndefined();
  });

  it("looks in the db", async () => {
    process.env.DATA_BACKEND = "memory";
    resetDb();
    const db = getDb();
    expect(await duplicateOf(db, "חלב")).toBeUndefined();
    const added = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "1" });
    if (!added.ok) throw new Error("add failed");
    expect(await duplicateOf(db, " חלב  ")).toEqual({ id: added.item.id, name: "חלב" });
    // Editing the item itself is fine; another item with the name is not.
    expect(await duplicateOf(db, "חלב", added.item.id)).toBeUndefined();
    expect(await duplicateOf(db, "חלב", "other")).toEqual({ id: added.item.id, name: "חלב" });
  });

  it("words the message", () => {
    expect(duplicateText(" חלב ")).toBe("חלב כבר במלאי");
  });
});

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

describe("saved toast", () => {
  const said = new URLSearchParams({ said: "נשמר: קינואה" }).toString();
  it("names the item", () => {
    expect(savedItemText("  קינואה ")).toBe("נשמר: קינואה");
  });
  it.each([
    ["/inventory", `/inventory?saved=i1&${said}`],
    ["/inventory?mode=count", `/inventory?mode=count&saved=i1&${said}`],
    ["/inventory?saved=old&said=x", `/inventory?saved=i1&${said}`],
  ])("adds the toast to %s", (to, want) => {
    expect(savedItemUrl(to, "i1", "קינואה")).toBe(want);
  });
  it.each(["/inventory/shopping", "/meals/m1", "/inventory/new?x=1", "/inventory#top"])("leaves %s alone", (to) => {
    expect(savedItemUrl(to, "i1", "קינואה")).toBe(to);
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
