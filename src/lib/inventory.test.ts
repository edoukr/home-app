import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addItem,
  addToList,
  adjustHave,
  adjustWant,
  chipLow,
  chipText,
  cycleState,
  defaultCounted,
  dismissSuggestion,
  haveAll,
  missingText,
  nextState,
  subText,
  suggestions,
  toggleNeedNow,
  countLow,
  deleteItem,
  deleteItems,
  selectedText,
  bulkDeleteQuestion,
  CATEGORIES,
  DEFAULT_CATEGORY,
  getItem,
  groupByCategory,
  isCategory,
  isLow,
  isPlace,
  listItems,
  lowCountText,
  emptyListText,
  EMPTY_PANTRY_TEXT,
  rowChipText,
  showCount,
  lowItems,
  needsBuying,
  parseQuantity,
  parseViewMode,
  priceInputText,
  stepAmount,
  toBuy,
  fromStored,
  updateItem,
  validateItem,
  deletedText,
  deleteItemsWithUndo,
  needsBulkConfirm,
  undoDelete,
  listItemsWithLastUse,
  TRASH,
  type Item,
} from "./inventory";
import { logUse, USES_COLLECTION, type Use } from "./inventory-usage";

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
  counted: true,
  state: "have",
  needNow: false,
  hiddenUntil: null,
  store: "",
  storeId: "",
  price: null,
  note: "",
  checked: false,
  addedBy: "",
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
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 1, counted: true, storeId: "", price: null, note: "" },
    });
  });
  it("accepts every field", () => {
    expect(validateItem({ ...good, want: "0", storeId: " s1 ", price: "7,9" })).toEqual({
      ok: true,
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 0, counted: true, storeId: "s1", price: 790, note: "" },
    });
  });
  it("takes a unit and decimals", () => {
    expect(validateItem({ ...good, unit: "ק״ג", amount: "1,5", want: "0.25" })).toMatchObject({
      ok: true,
      value: { unit: "ק״ג", amount: 1.5, want: 0.25, counted: true },
    });
  });
  it("rejects an unknown unit", () => {
    expect(validateItem({ ...good, unit: "מטר" })).toMatchObject({ ok: false, errors: { unit: expect.any(String) } });
  });
  it("reports every bad field", () => {
    const r = validateItem({ name: " ", place: "x", unit: "x", counted: "maybe", amount: "-1", want: "q", price: "0" });
    expect(r).toMatchObject({ ok: false });
    expect(Object.keys((r as { errors: object }).errors).sort()).toEqual(
      ["amount", "category", "counted", "name", "place", "price", "unit", "want"],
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
  it("parseViewMode defaults to category", () => {
    expect(parseViewMode(undefined)).toBe("category");
    expect(parseViewMode("junk")).toBe("category");
    expect(parseViewMode("category")).toBe("category");
    expect(parseViewMode("place")).toBe("category");
    expect(parseViewMode("store")).toBe("store");
  });
});

describe("texts", () => {
  it("lowCountText", () => {
    expect(lowCountText(0)).toBe("הכול במלאי");
    expect(lowCountText(1)).toBe("דבר אחד לקנות");
    expect(lowCountText(4)).toBe("4 דברים לקנות");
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
  it("adjusts what we have and ignores unknown ids", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "1" });
    const id = a.ok ? a.item.id : "";
    await adjustHave(db, id, -1);
    await adjustHave(db, id, -1);
    expect((await getItem(db, id))?.amount).toBe(0);
    await adjustHave(db, id, 1);
    expect((await getItem(db, id))?.amount).toBe(1);
    await adjustHave(db, "nope", 1);
  });
  it("fast taps are not lost: 5 parallel + add 5", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "0" });
    const id = a.ok ? a.item.id : "";
    await Promise.all([1, 2, 3, 4, 5].map(() => adjustHave(db, id, 1)));
    expect((await getItem(db, id))?.amount).toBe(5);
    await Promise.all([1, 2, 3].map(() => adjustWant(db, id, 1)));
    expect((await getItem(db, id))?.want).toBe(4);
  });
  it("steps by the unit: 1 for ק״ג, 100 for גרם, never below 0", async () => {
    const db = getDb();
    const kg = await addItem(db, { ...good, unit: "ק״ג", amount: "1.5" });
    const g = await addItem(db, { ...good, name: "סוכר", unit: "גרם", counted: "yes", amount: "150" });
    const kgId = kg.ok ? kg.item.id : "";
    const gId = g.ok ? g.item.id : "";
    await adjustHave(db, kgId, -1);
    await adjustHave(db, gId, -1);
    expect((await getItem(db, kgId))?.amount).toBe(0.5);
    expect((await getItem(db, gId))?.amount).toBe(50);
    await adjustHave(db, kgId, -1);
    await adjustHave(db, gId, -1);
    expect((await getItem(db, kgId))?.amount).toBe(0);
    expect((await getItem(db, gId))?.amount).toBe(0);
    await adjustHave(db, gId, 1);
    expect((await getItem(db, gId))?.amount).toBe(100);
    await adjustWant(db, gId, 1);
    expect((await getItem(db, gId))?.want).toBe(101);
  });
  it("want never goes below 0", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, want: "0" });
    const id = a.ok ? a.item.id : "";
    await adjustWant(db, id, -1);
    expect((await getItem(db, id))?.want).toBe(0);
  });
  it("logs a use only for a − that changed something", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "1" });
    const id = a.ok ? a.item.id : "";
    const at = new Date("2026-12-04T08:00:00Z");
    await adjustHave(db, id, 1, at);
    await adjustHave(db, "nope", -1, at);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
    await adjustHave(db, id, -1, at);
    await adjustHave(db, id, -1, at); // 1 -> 2 -> 1 -> 0, so this one logs too
    await adjustHave(db, id, -1, at); // already 0: nothing changed, no use
    expect(await db.repo("inventory-uses").list()).toHaveLength(2);
    await deleteItem(db, id);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
  });
  it("does not count an item that is not counted", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    await adjustHave(db, id, -1);
    expect((await getItem(db, id))?.amount).toBe(0);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
  });
  it("haveAll sets amount = want and clears need-now", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "0", want: "3" });
    const id = a.ok ? a.item.id : "";
    await toggleNeedNow(db, id);
    await haveAll(db, id);
    expect(await getItem(db, id)).toMatchObject({ amount: 3, needNow: false });
    await haveAll(db, "nope");
  });
  it("haveAll on an item we do not count sets the state back to have", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    await cycleState(db, id);
    await cycleState(db, id); // out
    await haveAll(db, id);
    expect(await getItem(db, id)).toMatchObject({ state: "have", needNow: false });
  });
  it("the cart toggles need-now; it stays on the list while low", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    expect(await countLow(db)).toBe(0);
    await toggleNeedNow(db, id);
    expect(await countLow(db)).toBe(1);
    await toggleNeedNow(db, id);
    // "נגמר" took the amount to 0, so it is still low after the flag is cleared.
    expect(await countLow(db)).toBe(1);
    const low = await addItem(db, { ...good, name: "פסטה", amount: "0" });
    const lowId = low.ok ? low.item.id : "";
    await toggleNeedNow(db, lowId);
    await toggleNeedNow(db, lowId);
    expect(await countLow(db)).toBe(2);
  });
  it("the cart on a counted item sets the amount to 0; not counted keeps it", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "1", want: "1" });
    const id = a.ok ? a.item.id : "";
    await toggleNeedNow(db, id);
    expect(await getItem(db, id)).toMatchObject({ needNow: true, amount: 0 });
    expect(rowChipText((await getItem(db, id))!)).toBe("0");
    const n = await addItem(db, { ...good, name: "מלח", counted: "no" });
    const nid = n.ok ? n.item.id : "";
    await toggleNeedNow(db, nid);
    expect(await getItem(db, nid)).toMatchObject({ needNow: true, amount: 0, counted: false });
  });
  it("addToList sets need-now (and keeps it when tapped twice)", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    await addToList(db, id);
    await addToList(db, id);
    expect((await getItem(db, id))?.needNow).toBe(true);
  });
  it("dismissSuggestion hides it for 7 days", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    await dismissSuggestion(db, id, new Date("2026-12-04T08:00:00Z"));
    expect((await getItem(db, id))?.hiddenUntil).toBe("2026-12-11T08:00:00.000Z");
    await dismissSuggestion(db, "nope");
  });
  it("נגמר teaches the rate: one use on, none after undo, nothing for addToList", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    const uses = () => db.repo("inventory-uses").list();
    await addToList(db, id);
    expect(await uses()).toHaveLength(0);
    await toggleNeedNow(db, id); // already on the list: this turns it off
    expect(await uses()).toHaveLength(0);
    await toggleNeedNow(db, id, "", "", new Date("2026-12-01T08:00:00Z"));
    expect(await uses()).toHaveLength(1);
    await adjustHave(db, id, 1); // "נגמר" left none; buy one
    await adjustHave(db, id, -1, new Date("2026-12-02T08:00:00Z"));
    expect(await uses()).toHaveLength(2);
    // The undo removes the "נגמר" use only; the "−" use stays.
    await toggleNeedNow(db, id);
    expect(await uses()).toHaveLength(1);
    expect((await uses())[0]).not.toHaveProperty("kind");
    await toggleNeedNow(db, "nope");
  });
  it("cycleState into נגמר logs one use; leaving it undoes it", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    const uses = () => db.repo("inventory-uses").list();
    await cycleState(db, id); // soon
    expect(await uses()).toHaveLength(0);
    await cycleState(db, id); // out
    expect(await uses()).toHaveLength(1);
    await cycleState(db, id); // have
    expect(await uses()).toHaveLength(0);
  });
  it("cycleState goes יש -> נגמר בקרוב -> נגמר -> יש, only when not counted", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    const states = [];
    for (let i = 0; i < 3; i++) {
      await cycleState(db, id);
      states.push((await getItem(db, id))?.state);
    }
    expect(states).toEqual(["soon", "out", "have"]);
    const c = await addItem(db, { ...good, name: "פסטה" });
    const cId = c.ok ? c.item.id : "";
    await cycleState(db, cId);
    expect((await getItem(db, cId))?.state).toBe("have");
    await cycleState(db, "nope");
  });
  it("editing a not counted item keeps its amounts and state", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "4", want: "6" });
    const id = a.ok ? a.item.id : "";
    expect(await updateItem(db, id, { ...good, counted: "no", amount: "junk" })).toEqual({ ok: true });
    expect(await getItem(db, id)).toMatchObject({ counted: false, amount: 4, want: 6 });
    expect(await updateItem(db, id, { ...good, counted: "yes", amount: "2" })).toEqual({ ok: true });
    expect(await getItem(db, id)).toMatchObject({ counted: true, amount: 2 });
  });
  it("deletes", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    await deleteItem(db, a.ok ? a.item.id : "");
    expect(await listItems(db)).toEqual([]);
  });
  it("deletes several at once, each once, skipping empty ids", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const b = await addItem(db, { ...good, name: "פסטה" });
    const c = await addItem(db, { ...good, name: "קמח" });
    const ids = [a, b].map((r) => (r.ok ? r.item.id : ""));
    expect(await deleteItems(db, [...ids, ids[0], ""], "a@x.com")).toBe(2);
    expect((await listItems(db)).map((i) => i.name)).toEqual([c.ok ? c.item.name : ""]);
    expect(await deleteItems(db, [])).toBe(0);
  });
});

describe("delete with undo", () => {
  const me = "a@x.com";
  const t0 = new Date("2026-01-01T10:00:00Z");
  const after = (s: number) => new Date(t0.getTime() + s * 1000);

  it("words: one name, many, bulk confirm only above 5", () => {
    expect(deletedText(["חלב"])).toBe("נמחק: חלב");
    expect(deletedText(["חלב", "ביצים", "לחם"])).toBe("נמחקו 3 פריטים");
    expect([0, 1, 5, 6, 20].map(needsBulkConfirm)).toEqual([false, false, false, true, true]);
  });
  it("undo brings the item back with the same id, rate, list state and uses", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "חלב" });
    const id = a.ok ? a.item.id : "";
    await toggleNeedNow(db, id, "me", me, t0);
    await logUse(db, id, t0);
    await logUse(db, id, after(5));
    const before = await listItemsWithLastUse(db);
    const result = await deleteItemsWithUndo(db, [id, id, "", "missing"], me, me, t0);
    expect(result).toMatchObject({ count: 1, text: "נמחק: חלב" });
    expect(await listItems(db)).toEqual([]);
    expect(await db.repo<Use>(USES_COLLECTION).list()).toEqual([]);
    expect(await undoDelete(db, result.undoId, me, me, after(8))).toBe(true);
    expect(await listItemsWithLastUse(db)).toEqual(before);
    expect(await db.repo<Use>(USES_COLLECTION).list()).toHaveLength(3);
    // One undo per record.
    expect(await undoDelete(db, result.undoId, me, me, after(9))).toBe(false);
  });
  it("undoes a bulk delete as a whole, and counts it in the text", async () => {
    const db = getDb();
    for (const name of ["א", "ב", "ג"]) await addItem(db, { ...good, name });
    const ids = (await listItems(db)).map((i) => i.id);
    const result = await deleteItemsWithUndo(db, ids, me, me, t0);
    expect(result).toMatchObject({ count: 3, text: "נמחקו 3 פריטים" });
    expect(await undoDelete(db, result.undoId, me, me, after(1))).toBe(true);
    expect((await listItems(db)).map((i) => i.id).sort()).toEqual([...ids].sort());
  });
  it("nothing to delete gives no undo", async () => {
    expect(await deleteItemsWithUndo(getDb(), ["nope"], me, me, t0)).toEqual({ count: 0, text: "", undoId: "" });
  });
  it("refuses another person, an unknown id and a late undo", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const result = await deleteItemsWithUndo(db, [a.ok ? a.item.id : ""], me, me, t0);
    expect(await undoDelete(db, result.undoId, "b@x.com", "", after(1))).toBe(false);
    expect(await undoDelete(db, "unknown", me, me, after(1))).toBe(false);
    expect(await undoDelete(db, result.undoId, me, me, after(31))).toBe(false);
    expect(await listItems(db)).toEqual([]);
    // The late undo used up the record.
    expect(await undoDelete(db, result.undoId, me, me, after(2))).toBe(false);
  });
  it("purges old trash on the next delete", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    await deleteItemsWithUndo(db, [a.ok ? a.item.id : ""], me, me, t0);
    const b = await addItem(db, { ...good, name: "אחר" });
    await deleteItemsWithUndo(db, [b.ok ? b.item.id : ""], me, me, new Date(t0.getTime() + 2 * 3600_000));
    expect(await db.repo(TRASH).list()).toHaveLength(1);
  });
});

describe("select mode text", () => {
  it("counts the picked rows", () => {
    expect(selectedText(0)).toBe("לא נבחרו פריטים");
    expect(selectedText(1)).toBe("נבחר פריט אחד");
    expect(selectedText(3)).toBe("נבחרו 3 פריטים");
  });
  it("asks before deleting", () => {
    expect(bulkDeleteQuestion(1)).toBe("למחוק פריט אחד?");
    expect(bulkDeleteQuestion(4)).toBe("למחוק 4 פריטים?");
  });
});

describe("items saved before \"want\"", () => {
  it("fromStored keeps want, else uses the old lowAt, else the default", () => {
    const base = { id: "1", name: "חלב", place: "מקרר" as const, amount: 1, store: "", price: null, createdAt: "x" };
    expect(fromStored({ ...base, want: 2 }).want).toBe(2);
    expect(fromStored({ ...base, lowAt: 3 }).want).toBe(3);
    expect(fromStored(base)).toEqual({ ...base, category: "אחר", unit: "יח׳", want: 1, counted: true, state: "have", needNow: false, hiddenUntil: null, storeId: "", note: "", checked: false, addedBy: "" });
    expect(fromStored({ ...base, storeId: "s1" }).storeId).toBe("s1");
    expect(fromStored({ ...base, counted: false, state: "out", needNow: true, hiddenUntil: "x" })).toMatchObject({ counted: false, state: "out", needNow: true, hiddenUntil: "x" });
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

describe("new item fields", () => {
  it("counting follows the unit by default", () => {
    expect(defaultCounted("יח׳")).toBe(true);
    expect(defaultCounted("ליטר")).toBe(true);
    expect(defaultCounted("ק״ג")).toBe(true);
    expect(defaultCounted("גרם")).toBe(false);
    expect(defaultCounted("מ״ל")).toBe(false);
    expect(validateItem({ ...good, unit: "גרם", amount: "" })).toMatchObject({ ok: true, value: { counted: false, amount: 0 } });
    expect(validateItem({ ...good, unit: "גרם", counted: "yes" })).toMatchObject({ ok: true, value: { counted: true, amount: 2 } });
    expect(validateItem({ ...good, counted: "no", want: "x" })).toMatchObject({ ok: true, value: { counted: false, amount: 0, want: 1 } });
    expect(validateItem({ ...good, unit: "x", counted: "yes" })).toMatchObject({ ok: false });
    expect(validateItem({ ...good, unit: "x" })).toMatchObject({ ok: false });
  });
  it("nextState cycles", () => {
    expect(nextState("have")).toBe("soon");
    expect(nextState("soon")).toBe("out");
    expect(nextState("out")).toBe("have");
  });
  it("needsBuying: need-now, or low when counted, or not יש when not counted", () => {
    expect(needsBuying(item("1"))).toBe(false);
    expect(needsBuying(item("1", { needNow: true }))).toBe(true);
    expect(needsBuying(item("1", { amount: 0 }))).toBe(true);
    expect(needsBuying(item("1", { counted: false, amount: 0 }))).toBe(false);
    expect(needsBuying(item("1", { counted: false, state: "soon" }))).toBe(true);
    expect(needsBuying(item("1", { counted: false, state: "out" }))).toBe(true);
    expect(lowItems([item("1", { counted: false, state: "out" }), item("2")]).map((i) => i.id)).toEqual(["1"]);
  });
  it("missingText, chipText, chipLow", () => {
    expect(missingText(item("1", { amount: 0, want: 2 }))).toBe("חסר 2");
    expect(missingText(item("1", { amount: 1, want: 2, unit: "ק״ג" }))).toBe("חסר 1 ק״ג");
    expect(missingText(item("1"))).toBe("");
    expect(missingText(item("1", { counted: false, state: "out" }))).toBe("");
    expect(chipText(item("1", { amount: 1, want: 2 }))).toBe("1 מתוך 2");
    expect(chipText(item("1", { amount: 250, want: 500, unit: "גרם" }))).toBe("250 מתוך 500 גרם");
    expect(chipText(item("1", { counted: false, state: "soon" }))).toBe("נגמר בקרוב");
    expect(chipLow(item("1", { amount: 1, want: 2 }))).toBe(true);
    expect(chipLow(item("1"))).toBe(false);
    expect(chipLow(item("1", { counted: false, state: "out" }))).toBe(true);
    expect(chipLow(item("1", { counted: false }))).toBe(false);
  });
  it("rowChipText hides a plain one of one, otherwise says what is left", () => {
    expect(rowChipText(item("1", { amount: 1, want: 1 }))).toBe("");
    expect(showCount(item("1", { amount: 1, want: 1 }))).toBe(false);
    expect(rowChipText(item("1", { amount: 3, want: 6 }))).toBe("3");
    expect(rowChipText(item("1", { amount: 0, want: 1 }))).toBe("0");
    expect(rowChipText(item("1", { amount: 2, want: 1 }))).toBe("2");
    expect(rowChipText(item("1", { amount: 250, want: 500, unit: "גרם" }))).toBe("250 גרם");
    expect(rowChipText(item("1", { amount: 0, want: 2, unit: "ק״ג" }))).toBe("0 ק״ג");
    expect(rowChipText(item("1", { counted: false, state: "soon" }))).toBe("נגמר בקרוב");
    expect(rowChipText(item("1", { counted: false }))).toBe("יש");
  });
  it("emptyListText tells an empty pantry from an all-in-stock one", () => {
    expect(emptyListText(0)).toEqual({ title: "המלאי ריק", hint: "מוסיפים פריטים כדי שנדע מה חסר." });
    expect(emptyListText(3)).toEqual({ title: "אין מה לקנות", hint: "הכול במלאי." });
    expect(EMPTY_PANTRY_TEXT).toBe("להוסיף מה יש במטבח");
  });
  it("subText: place, days left, what is missing", () => {
    expect(subText(item("1"), undefined)).toBe("מקרר");
    expect(subText(item("1", { amount: 0, want: 1 }), undefined)).toBe("מקרר · חסר 1");
    expect(subText(item("1", { amount: 2 }), 1)).toBe("מקרר · ייגמר בעוד ~2 ימים");
    expect(subText(item("1", { counted: false }), 1)).toBe("מקרר");
  });
});

describe("suggestions", () => {
  const now = new Date("2026-12-04T08:00:00Z");
  const rates = { "1": 1, "2": 1, "3": 1, "4": 1, "5": 1, "6": 1 };
  it("lists counted items that run out soon, not on the list, not hidden, soonest first", () => {
    const list = [
      item("1", { name: "ב", amount: 3 }),
      item("2", { name: "א", amount: 2 }),
      item("3", { name: "ג", amount: 2, needNow: true }),
      item("4", { name: "ד", amount: 2, counted: false }),
      item("5", { name: "ה", amount: 2, hiddenUntil: "2026-12-05T00:00:00.000Z" }),
      item("6", { name: "ו", amount: 2, hiddenUntil: "2026-12-04T08:00:00.000Z" }),
      item("7", { name: "ז", amount: 1 }),
      item("8", { name: "ח", amount: 2 }),
      item("9", { name: "ט", amount: 2 }),
    ];
    expect(suggestions(list, { ...rates, "9": 1 }, 3, now).map((i) => i.id)).toEqual(["2", "6", "9", "1"]);
  });
  it("is empty when nothing runs out", () => {
    expect(suggestions([item("1", { amount: 9 })], rates, 3, now)).toEqual([]);
  });
});

describe("countLow", () => {
  it("counts the list", async () => {
    const db = getDb();
    await addItem(db, { name: "חלב", place: "מקרר", category: "אחר", amount: "0" });
    await addItem(db, { name: "אורז", place: "מזווה", category: "אחר", amount: "5", counted: "no" });
    expect(await countLow(db)).toBe(1);
  });
});

describe("note, checked, addedBy", () => {
  it("note is trimmed and limited", () => {
    expect(validateItem({ ...good, note: " 3% " })).toMatchObject({ ok: true, value: { note: "3%" } });
    expect(validateItem({ ...good })).toMatchObject({ ok: true, value: { note: "" } });
    expect(validateItem({ ...good, note: "x".repeat(61) })).toMatchObject({ ok: false, errors: { note: expect.any(String) } });
  });
  it("new items are not checked and remember who added them", async () => {
    const db = getDb();
    const a = await addItem(db, good, new Date(), "דנה");
    expect(await getItem(db, a.ok ? a.item.id : "")).toMatchObject({ note: "", checked: false, addedBy: "דנה" });
    const b = await addItem(db, good);
    expect(await getItem(db, b.ok ? b.item.id : "")).toMatchObject({ addedBy: "" });
  });
  it("the cart button remembers who, and clears the tick", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const id = a.ok ? a.item.id : "";
    await db.repo<Item>("inventory").update(id, { checked: true });
    await toggleNeedNow(db, id, "דנה");
    expect(await getItem(db, id)).toMatchObject({ needNow: true, addedBy: "דנה", checked: false });
    await db.repo<Item>("inventory").update(id, { checked: true });
    await toggleNeedNow(db, id);
    expect(await getItem(db, id)).toMatchObject({ needNow: false, checked: false });
    await addToList(db, id, "רון");
    expect(await getItem(db, id)).toMatchObject({ needNow: true, addedBy: "רון" });
    await addToList(db, id);
    expect(await getItem(db, id)).toMatchObject({ addedBy: "" });
  });
  it("haveAll clears the tick", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const id = a.ok ? a.item.id : "";
    await db.repo<Item>("inventory").update(id, { checked: true });
    await haveAll(db, id);
    expect(await getItem(db, id)).toMatchObject({ checked: false });
  });
});
