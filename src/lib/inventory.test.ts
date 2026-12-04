import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { logUse } from "@/lib/inventory-usage";
import { saveSettings } from "@/lib/settings";
import {
  addItem,
  adjustAmount,
  countLow,
  deleteItem,
  CATEGORIES,
  DEFAULT_CATEGORY,
  getItem,
  groupByCategory,
  groupByPlace,
  isCategory,
  isLow,
  isPlace,
  listItems,
  lowCountText,
  lowItems,
  needsBuying,
  parseQuantity,
  parseViewMode,
  priceInputText,
  shoppingGroups,
  shoppingLine,
  shoppingListText,
  stepAmount,
  toBuy,
  fromStored,
  updateItem,
  validateItem,
  type Item,
} from "./inventory";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const item = (id: string, o: Partial<Item> = {}): Item => ({
  id,
  name: "חלב",
  place: "מקרר",
  category: "מוצרי חלב וביצים",
  amount: 3,
  unit: "יח׳",
  want: 1,
  store: "",
  price: null,
  createdAt: "2026-12-04T08:00:00.000Z",
  ...o,
});

const good = { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: "2" };

describe("parseQuantity", () => {
  it("accepts whole numbers in range", () => {
    expect(parseQuantity("0")).toBe(0);
    expect(parseQuantity(" 12 ")).toBe(12);
    expect(parseQuantity("9999")).toBe(9999);
  });
  it("accepts up to 2 decimals, with . or ,", () => {
    expect(parseQuantity("1.5")).toBe(1.5);
    expect(parseQuantity("0,5")).toBe(0.5);
    expect(parseQuantity("2.25")).toBe(2.25);
    expect(parseQuantity("9999.00")).toBe(9999);
  });
  it("rejects the rest", () => {
    for (const bad of ["", "-1", "1.", ".5", "1.234", "abc", "10000", "12345", "9999.5"]) expect(parseQuantity(bad)).toBeUndefined();
  });
});

describe("isPlace", () => {
  it("knows places", () => {
    expect(isPlace("מקפיא")).toBe(true);
    expect(isPlace("מרתף")).toBe(false);
  });
});

describe("validateItem", () => {
  it("accepts the minimum and applies defaults", () => {
    expect(validateItem(good)).toEqual({
      ok: true,
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 1, store: "", price: null },
    });
  });
  it("accepts every field", () => {
    expect(validateItem({ ...good, want: "0", store: " שופרסל ", price: "7,9" })).toEqual({
      ok: true,
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 0, store: "שופרסל", price: 790 },
    });
  });
  it("takes a unit and decimals", () => {
    expect(validateItem({ ...good, unit: "ק״ג", amount: "1,5", want: "0.25" })).toMatchObject({
      ok: true,
      value: { unit: "ק״ג", amount: 1.5, want: 0.25 },
    });
  });
  it("rejects an unknown unit", () => {
    expect(validateItem({ ...good, unit: "מטר" })).toMatchObject({ ok: false, errors: { unit: expect.any(String) } });
  });
  it("reports every bad field", () => {
    const r = validateItem({ name: " ", place: "x", unit: "x", amount: "-1", want: "q", store: "a".repeat(81), price: "0" });
    expect(r).toMatchObject({ ok: false });
    expect(Object.keys((r as { errors: object }).errors).sort()).toEqual(
      ["amount", "category", "name", "place", "price", "store", "unit", "want"],
    );
  });
  it("treats missing input as empty", () => {
    expect(validateItem({})).toMatchObject({ ok: false });
  });
  it("rejects a too long name", () => {
    expect(validateItem({ ...good, name: "a".repeat(81) })).toMatchObject({ ok: false });
  });
});

describe("isLow / lowItems", () => {
  it("is low only below what we want (1 milk of 1 is fine)", () => {
    expect(isLow({ amount: 1, want: 1 })).toBe(false);
    expect(isLow({ amount: 0, want: 1 })).toBe(true);
    expect(isLow({ amount: 1, want: 4 })).toBe(true);
    expect(isLow({ amount: 0, want: 0 })).toBe(false);
  });
  it("toBuy is what is missing, never negative", () => {
    expect(toBuy({ amount: 1, want: 4 })).toBe(3);
    expect(toBuy({ amount: 5, want: 2 })).toBe(0);
    expect(toBuy({ amount: 0.1, want: 0.3 })).toBe(0.2);
  });
  it("orders low items by category (supermarket order), then name", () => {
    const list = [
      item("1", { name: "ב", category: "ניקיון", amount: 0 }),
      item("2", { name: "ב", amount: 0 }),
      item("3", { name: "א", amount: 0 }),
      item("4", { name: "ג", amount: 9 }),
      item("5", { name: "א", amount: 0 }),
    ];
    expect(lowItems(list).map((i) => i.id)).toEqual(["3", "5", "2", "1"]);
  });
});

describe("groupByPlace", () => {
  it("groups in place order and skips empty places", () => {
    const groups = groupByPlace([
      item("1", { name: "ב", place: "ניקיון" }),
      item("2", { name: "ב" }),
      item("3", { name: "א" }),
    ]);
    expect(groups.map((g) => [g.place, g.items.map((i) => i.id)])).toEqual([
      ["מקרר", ["3", "2"]],
      ["ניקיון", ["1"]],
    ]);
  });
  it("is empty with no items", () => {
    expect(groupByPlace([])).toEqual([]);
  });
});

describe("categories", () => {
  it("has the supermarket order, ending with אחר", () => {
    expect(CATEGORIES).toHaveLength(18);
    expect(CATEGORIES[0]).toBe("פירות וירקות");
    expect(CATEGORIES[17]).toBe("אחר");
    expect(DEFAULT_CATEGORY).toBe("אחר");
  });
  it("isCategory", () => {
    expect(isCategory("אפייה")).toBe(true);
    expect(isCategory("")).toBe(false);
  });
  it("requires a category", () => {
    expect(validateItem({ ...good, category: "" })).toMatchObject({ ok: false, errors: { category: expect.any(String) } });
    expect(validateItem({ ...good, category: "x" })).toMatchObject({ ok: false });
  });
  it("groupByCategory: category order, by name, skips empty", () => {
    const groups = groupByCategory([
      item("1", { name: "ב", category: "ניקיון" }),
      item("2", { name: "ב" }),
      item("3", { name: "א" }),
      item("4", { name: "ק", category: "פירות וירקות" }),
    ]);
    expect(groups.map((g) => [g.category, g.items.map((i) => i.id)])).toEqual([
      ["פירות וירקות", ["4"]],
      ["מוצרי חלב וביצים", ["3", "2"]],
      ["ניקיון", ["1"]],
    ]);
    expect(groupByCategory([])).toEqual([]);
  });
  it("shoppingGroups only has what to buy", () => {
    const groups = shoppingGroups([item("1", { amount: 0 }), item("2", { category: "ניקיון" })]);
    expect(groups.map((g) => g.category)).toEqual(["מוצרי חלב וביצים"]);
  });
  it("parseViewMode defaults to category", () => {
    expect(parseViewMode(undefined)).toBe("category");
    expect(parseViewMode("junk")).toBe("category");
    expect(parseViewMode("category")).toBe("category");
    expect(parseViewMode("place")).toBe("place");
  });
});

describe("texts", () => {
  it("lowCountText", () => {
    expect(lowCountText(0)).toBe("הכול במלאי");
    expect(lowCountText(1)).toBe("דבר אחד לקנות");
    expect(lowCountText(4)).toBe("4 דברים לקנות");
  });
  it("shoppingLine", () => {
    expect(shoppingLine(item("1"))).toBe("חלב");
    expect(shoppingLine(item("1", { store: "שופרסל" }))).toBe("חלב · שופרסל");
    expect(shoppingLine(item("1", { store: "שופרסל", price: 790 }))).toBe("חלב · שופרסל · ₪7.90");
    expect(shoppingLine(item("1", { price: 1000 }))).toBe("חלב · ₪10");
    expect(shoppingLine(item("1", { amount: 1, want: 4, store: "שופרסל" }))).toBe("חלב ×3 · שופרסל");
  });
  it("shoppingLine uses the unit", () => {
    expect(shoppingLine(item("1", { name: "קמח", unit: "ק״ג", amount: 0, want: 2 }))).toBe("קמח 2 ק״ג");
    expect(shoppingLine(item("1", { name: "קמח", unit: "ק״ג", amount: 0.5, want: 2, store: "שופרסל" }))).toBe("קמח 1.5 ק״ג · שופרסל");
    expect(shoppingLine(item("1", { name: "שמן", unit: "מ״ל", amount: 300, want: 1000 }))).toBe("שמן 700 מ״ל");
    // runs out soon but not below want: buy one step
    expect(shoppingLine(item("1", { name: "אורז", unit: "גרם", amount: 500, want: 100 }))).toBe("אורז 100 גרם");
    expect(shoppingLine(item("1", { amount: 0, want: 1.5 }))).toBe("חלב ×1.5");
  });
  it("shoppingListText", () => {
    expect(shoppingListText([item("1")])).toBe("");
    expect(shoppingListText([item("1", { amount: 0, store: "שופרסל" }), item("2", { name: "סבון", category: "ניקיון", amount: 1, want: 3 }), item("3", { name: "תפוח", category: "פירות וירקות", amount: 0 })])).toBe(
      "רשימת קניות\n\nפירות וירקות\n- תפוח\n\nמוצרי חלב וביצים\n- חלב · שופרסל\n\nניקיון\n- סבון ×2",
    );
  });
  it("priceInputText", () => {
    expect(priceInputText(null)).toBe("");
    expect(priceInputText(790)).toBe("7.9");
  });
});

describe("stepAmount", () => {
  it("stays in range", () => {
    expect(stepAmount(3, 1)).toBe(4);
    expect(stepAmount(0, -1)).toBe(0);
    expect(stepAmount(9999, 1)).toBe(9999);
    expect(stepAmount(0.1, 0.2)).toBe(0.3);
  });
});

describe("storage", () => {
  it("adds, reads, lists and counts low", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "0" }, new Date("2026-12-04T08:00:00Z"));
    expect(a.ok && a.item.createdAt).toBe("2026-12-04T08:00:00.000Z");
    await addItem(db, { ...good, name: "פסטה", amount: "5" });
    expect(await listItems(db)).toHaveLength(2);
    expect(await countLow(db)).toBe(1);
    expect(await getItem(db, a.ok ? a.item.id : "")).toMatchObject({ name: "אורז" });
  });
  it("does not add an invalid item", async () => {
    const r = await addItem(getDb(), { name: "" });
    expect(r.ok).toBe(false);
    expect(await listItems(getDb())).toHaveLength(0);
  });
  it("updates, with not-found and validation", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const id = a.ok ? a.item.id : "";
    expect(await updateItem(db, id, { ...good, name: "אורז בסמטי" })).toEqual({ ok: true });
    expect(await getItem(db, id)).toMatchObject({ name: "אורז בסמטי" });
    expect(await updateItem(db, id, { name: "" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(await updateItem(db, "nope", good)).toEqual({ ok: false, notFound: true });
  });
  it("adjusts the amount and ignores unknown ids", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "1" });
    const id = a.ok ? a.item.id : "";
    await adjustAmount(db, id, -1);
    await adjustAmount(db, id, -1);
    expect((await getItem(db, id))?.amount).toBe(0);
    await adjustAmount(db, id, 1);
    expect((await getItem(db, id))?.amount).toBe(1);
    await adjustAmount(db, "nope", 1);
  });
  it("steps by the unit: 1 for ק״ג, 100 for גרם, never below 0", async () => {
    const db = getDb();
    const kg = await addItem(db, { ...good, unit: "ק״ג", amount: "1.5" });
    const g = await addItem(db, { ...good, name: "סוכר", unit: "גרם", amount: "150" });
    const kgId = kg.ok ? kg.item.id : "";
    const gId = g.ok ? g.item.id : "";
    await adjustAmount(db, kgId, -1);
    await adjustAmount(db, gId, -1);
    expect((await getItem(db, kgId))?.amount).toBe(0.5);
    expect((await getItem(db, gId))?.amount).toBe(50);
    await adjustAmount(db, kgId, -1);
    await adjustAmount(db, gId, -1);
    expect((await getItem(db, kgId))?.amount).toBe(0);
    expect((await getItem(db, gId))?.amount).toBe(0);
    await adjustAmount(db, gId, 1);
    expect((await getItem(db, gId))?.amount).toBe(100);
  });
  it("logs a use only for −", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    const at = new Date("2026-12-04T08:00:00Z");
    await adjustAmount(db, id, 1, at);
    await adjustAmount(db, "nope", -1, at);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
    await adjustAmount(db, id, -1, at);
    await adjustAmount(db, id, -1, new Date(at.getTime() + 86_400_000));
    expect(await db.repo("inventory-uses").list()).toHaveLength(2);
    // 3 amount, 1 use/day (2 uses over 1 day = 2/day): runs out soon.
    expect(await countLow(db, new Date(at.getTime() + 86_400_000))).toBe(1);
    await deleteItem(db, id);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
  });
  it("items that run out soon need buying, at least 1", () => {
    const m = item("1", { amount: 2, want: 1 });
    expect(needsBuying(m)).toBe(false);
    expect(needsBuying(m, { "1": 1 })).toBe(true);
    expect(needsBuying(m, { "1": 0.1 })).toBe(false);
    expect(lowItems([m], { "1": 1 })).toEqual([m]);
    expect(shoppingLine(m)).toBe("חלב");
    expect(shoppingListText([m], { "1": 1 })).toBe("רשימת קניות\n\nמוצרי חלב וביצים\n- חלב");
  });
  it("deletes", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    await deleteItem(db, a.ok ? a.item.id : "");
    expect(await listItems(db)).toEqual([]);
  });
});

describe("items saved before \"want\"", () => {
  it("fromStored keeps want, else uses the old lowAt, else the default", () => {
    const base = { id: "1", name: "חלב", place: "מקרר" as const, amount: 1, store: "", price: null, createdAt: "x" };
    expect(fromStored({ ...base, want: 2 }).want).toBe(2);
    expect(fromStored({ ...base, lowAt: 3 }).want).toBe(3);
    expect(fromStored(base)).toEqual({ ...base, category: "אחר", unit: "יח׳", want: 1 });
    expect(fromStored({ ...base, category: "אפייה" }).category).toBe("אפייה");
    expect(fromStored({ ...base, unit: "ק״ג" }).unit).toBe("ק״ג");
  });
  it("getItem and listItems read old items", async () => {
    const db = getDb();
    const old = await db.repo<{ id: string; [k: string]: unknown }>("inventory").create({
      name: "חלב", place: "מקרר", amount: 1, lowAt: 1, store: "", price: null, createdAt: "x",
    });
    expect((await getItem(db, old.id))?.want).toBe(1);
    expect((await getItem(db, old.id))?.category).toBe("אחר");
    expect(await getItem(db, "nope")).toBeUndefined();
    expect((await listItems(db)).filter(isLow)).toEqual([]);
  });
});

describe("soon days setting", () => {
  it("uses the given number of days", () => {
    const m = item("1", { amount: 5, unit: "יח׳" });
    expect(needsBuying(m, { "1": 1 })).toBe(false);
    expect(needsBuying(m, { "1": 1 }, 5)).toBe(true);
    expect(lowItems([m], { "1": 1 }, 5)).toEqual([m]);
    expect(shoppingGroups([m], { "1": 1 }, 5)).toHaveLength(1);
    expect(shoppingListText([m], { "1": 1 }, 5)).toContain("חלב");
  });
  it("countLow reads the settings", async () => {
    process.env.DATA_BACKEND = "memory";
    resetDb();
    const db = getDb();
    const added = await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "5", want: "1" });
    if (!added.ok) throw new Error("add failed");
    const at = new Date("2026-12-04T08:00:00Z");
    for (const d of [4, 3, 2, 1]) await logUse(db, added.item.id, new Date(at.getTime() - d * 86_400_000));
    expect(await countLow(db, at)).toBe(0);
    await saveSettings(db, { soonDays: "14", windowDays: "60" });
    expect(await countLow(db, at)).toBe(1);
  });
});
