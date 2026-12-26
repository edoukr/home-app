import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addItem,
  addToList,
  chipLow,
  chipText,
  defaultCounted,
  dismissSuggestion,
  undoSuggestion,
  missingText,
  isStockState,
  subText,
  suggestions,
  setAmount,
  setOnList,
  setState,
  addBought,
  undoBought,
  boughtText,
  buyAmount,
  chipTone,
  parseListMode,
  BOUGHT_UNDO,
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
  lowItems,
  needsBuying,
  parseQuantity,
  quantityError,
  QTY_ERROR,
  QTY_DECIMALS_ERROR,
  parseViewMode,
  priceInputText,
  toBuy,
  fromStored,
  updateItem,
  validateItem,
  deletedText,
  deleteItemsWithUndo,
  needsBulkConfirm,
  undoDelete,
  undoTakenText,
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
  min: o.min ?? o.want ?? 1,
  offList: false,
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

describe("quantityError", () => {
  it.each(["12.345", "1,234", "0.001", " 5.1234 ", "9999.999"])("%s: names the decimals rule", (raw) => {
    expect(quantityError(raw)).toBe(QTY_DECIMALS_ERROR);
  });
  it.each(["", "abc", "-1", "10000", "9999.5", "1.", ".5", "1/2", "½", "קילו"])("%s: names the range", (raw) => {
    expect(quantityError(raw)).toBe(QTY_ERROR);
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
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 1, min: 1, counted: true, storeId: "", price: null, note: "" },
    });
  });
  it("accepts every field", () => {
    expect(validateItem({ ...good, want: "0", storeId: " s1 ", price: "7,9" })).toEqual({
      ok: true,
      value: { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: 2, unit: "יח׳", want: 0, min: 0, counted: true, storeId: "s1", price: 790, note: "" },
    });
  });
  it("takes a unit and decimals", () => {
    expect(validateItem({ ...good, unit: "ק״ג", amount: "1,5", want: "0.25" })).toMatchObject({
      ok: true,
      value: { unit: "ק״ג", amount: 1.5, want: 0.25, counted: true },
    });
  });
  it("takes צריך up to משלימים עד, empty is the same", () => {
    expect(validateItem({ ...good, want: "4", min: "2" })).toMatchObject({ ok: true, value: { want: 4, min: 2 } });
    expect(validateItem({ ...good, want: "4", min: " " })).toMatchObject({ ok: true, value: { want: 4, min: 4 } });
    expect(validateItem({ ...good, want: "4", min: "5" })).toMatchObject({ ok: false, errors: { min: expect.any(String) } });
    expect(validateItem({ ...good, want: "4", min: "x" })).toMatchObject({ ok: false, errors: { min: expect.any(String) } });
    expect(validateItem({ ...good, counted: "no", min: "x" })).toMatchObject({ ok: true, value: { min: 1, want: 1 } });
  });
  it.each(["12.345", "x", "-1", "1/0"])("flags a bad צריך %s even when משלימים עד is also bad (#1625)", (min) => {
    for (const want of ["99999999", "-1", "q"]) {
      const r = validateItem({ ...good, want, min });
      expect((r as { errors: Record<string, string> }).errors.min).toEqual(expect.any(String));
      expect((r as { errors: Record<string, string> }).errors.want).toEqual(expect.any(String));
    }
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
  it("is low only below צריך (1 milk of 1 is fine)", () => {
    expect(isLow({ amount: 1, min: 1 })).toBe(false);
    expect(isLow({ amount: 0, min: 1 })).toBe(true);
    expect(isLow({ amount: 1, min: 4 })).toBe(true);
    expect(isLow({ amount: 0, min: 0 })).toBe(false);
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
  it("setAmount sets what we have, clamps, ignores unknown ids and items we do not count", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "1" });
    const id = a.ok ? a.item.id : "";
    await setAmount(db, id, 2.5);
    expect((await getItem(db, id))?.amount).toBe(2.5);
    await setAmount(db, id, 99999);
    expect((await getItem(db, id))?.amount).toBe(9999);
    await setAmount(db, id, -3);
    expect((await getItem(db, id))?.amount).toBe(0);
    await setAmount(db, "nope", 1);
    const n = await addItem(db, { ...good, name: "מלח", counted: "no" });
    const nid = n.ok ? n.item.id : "";
    await setAmount(db, nid, 5);
    expect((await getItem(db, nid))?.amount).toBe(0);
  });
  describe("setAmount: a − that takes back a recent + is not use", () => {
    const t0 = new Date("2026-12-12T10:00:00Z");
    const at = (s: number) => new Date(t0.getTime() + s * 1000);
    const setup = async (amount: string) => {
      const db = getDb();
      const a = await addItem(db, { ...good, name: `חלב-${amount}`, amount });
      const id = a.ok ? a.item.id : "";
      const uses = async () => (await db.repo<Use>(USES_COLLECTION).list({ where: [{ field: "itemId", op: "==", value: id }] })).length;
      return { db, id, uses };
    };
    it("+5 then −10 (clamped at 0) logs only the one real use", async () => {
      const { db, id, uses } = await setup("1");
      for (let i = 1; i <= 5; i++) await setAmount(db, id, 1 + i, at(i));
      for (let i = 1; i <= 10; i++) await setAmount(db, id, Math.max(0, 6 - i), at(5 + i));
      expect((await getItem(db, id))?.amount).toBe(0);
      expect(await uses()).toBe(1);
      expect((await getItem(db, id))).not.toHaveProperty("upCredit");
    });
    it("a − after more than a minute is use", async () => {
      const { db, id, uses } = await setup("2");
      await setAmount(db, id, 3, at(0));
      await setAmount(db, id, 2, at(61));
      expect(await uses()).toBe(1);
    });
    it("a − within a minute but bigger than the + counts once", async () => {
      const { db, id, uses } = await setup("2");
      await setAmount(db, id, 3, at(0));
      await setAmount(db, id, 0, at(10));
      expect(await uses()).toBe(1);
    });
    it("a − with no + before is use, each time", async () => {
      const { db, id, uses } = await setup("5");
      await setAmount(db, id, 4, at(0));
      await setAmount(db, id, 3, at(1));
      expect(await uses()).toBe(2);
    });
    it("a correction is used up once: the second − is use", async () => {
      const { db, id, uses } = await setup("2");
      await setAmount(db, id, 3, at(0));
      await setAmount(db, id, 2, at(5));
      await setAmount(db, id, 1, at(6));
      expect(await uses()).toBe(1);
    });
  });
  it.each([
    ["setAmount", async (db: ReturnType<typeof getDb>, id: string, n: number) => setAmount(db, id, n)],
    ["updateItem", async (db: ReturnType<typeof getDb>, id: string, n: number) => void (await updateItem(db, id, { ...good, name: "ביצים", amount: String(n), min: "1" }))],
  ])("%s: raising the amount to the minimum takes the item off the list", async (_n, raise) => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "ביצים", amount: "1", min: "1" });
    const id = a.ok ? a.item.id : "";
    await setOnList(db, id, true, "x");
    expect((await getItem(db, id))?.needNow).toBe(true);
    await raise(db, id, 3);
    const item = (await getItem(db, id))!;
    expect(item.needNow).toBe(false);
    expect(needsBuying(item)).toBe(false);
  });
  it("keeps a hand-marked item on the list when the amount rises but stays below the minimum", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "חלב", amount: "0", min: "3", want: "5" });
    const id = a.ok ? a.item.id : "";
    await addToList(db, id, "x");
    await setAmount(db, id, 1);
    expect((await getItem(db, id))?.needNow).toBe(true);
    await updateItem(db, id, { ...good, name: "חלב", amount: "2", min: "3", want: "5" });
    expect((await getItem(db, id))?.needNow).toBe(true);
  });
  it("keeps a hand-marked item on the list when the amount goes down", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "סוכר", amount: "5", min: "1" });
    const id = a.ok ? a.item.id : "";
    await setOnList(db, id, true, "x");
    await setAmount(db, id, 4);
    expect((await getItem(db, id))?.needNow).toBe(true);
  });
  it("setAmount logs a use only when the amount went down", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "3" });
    const id = a.ok ? a.item.id : "";
    const at = new Date("2026-12-04T08:00:00Z");
    const uses = () => db.repo("inventory-uses").list();
    await setAmount(db, id, 5, at);
    await setAmount(db, id, 5, at);
    expect(await uses()).toHaveLength(0);
    await setAmount(db, id, 2, at);
    expect(await uses()).toHaveLength(1);
    await deleteItem(db, id);
    expect(await uses()).toHaveLength(0);
  });
  it("setState picks a state, only for items we do not count", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    await setState(db, id, "soon");
    expect((await getItem(db, id))?.state).toBe("soon");
    await setState(db, id, "soon");
    await setState(db, id, "have");
    expect((await getItem(db, id))?.state).toBe("have");
    const c = await addItem(db, { ...good, name: "פסטה" });
    const cId = c.ok ? c.item.id : "";
    await setState(db, cId, "out");
    expect((await getItem(db, cId))?.state).toBe("have");
    await setState(db, "nope", "out");
    expect(isStockState("out")).toBe(true);
    expect(isStockState("gone")).toBe(false);
  });
  it("setState into נגמר logs one use; leaving it undoes it; יש clears need-now", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    const uses = () => db.repo("inventory-uses").list();
    await setState(db, id, "soon");
    expect(await uses()).toHaveLength(0);
    await setState(db, id, "out");
    expect(await uses()).toHaveLength(1);
    await setState(db, id, "soon");
    expect(await uses()).toHaveLength(0);
    await addToList(db, id);
    await setState(db, id, "have");
    expect(await getItem(db, id)).toMatchObject({ state: "have", needNow: false });
  });
  it("setOnList: on puts it on the list, off takes it off even while low", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    expect(await countLow(db)).toBe(0);
    await setOnList(db, id, true, "דנה");
    expect(await getItem(db, id)).toMatchObject({ needNow: true, offList: false, addedBy: "דנה" });
    await setOnList(db, id, true);
    await setOnList(db, id, false);
    expect(await getItem(db, id)).toMatchObject({ needNow: false });
    expect(await countLow(db)).toBe(0);
    // Low by amount: taking it off holds until the amount changes.
    const low = await addItem(db, { ...good, name: "פסטה", amount: "0" });
    const lowId = low.ok ? low.item.id : "";
    expect(await countLow(db)).toBe(1);
    await setOnList(db, lowId, false);
    expect(await countLow(db)).toBe(0);
    await setAmount(db, lowId, 0.5);
    expect(await countLow(db)).toBe(1);
    await setOnList(db, lowId, false);
    await setOnList(db, lowId, true);
    expect(await getItem(db, lowId)).toMatchObject({ offList: false, needNow: true });
    await setOnList(db, "nope", true);
  });
  it("taken off the list comes back when the state or an edit changes it", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, counted: "no" });
    const id = a.ok ? a.item.id : "";
    await setState(db, id, "out");
    await setOnList(db, id, false);
    expect(await countLow(db)).toBe(0);
    await setState(db, id, "soon");
    expect(await countLow(db)).toBe(1);
    const c = await addItem(db, { ...good, name: "פסטה", amount: "0" });
    const cId = c.ok ? c.item.id : "";
    await setOnList(db, cId, false);
    expect(await updateItem(db, cId, { ...good, name: "פסטה", amount: "0", note: "ברילה" })).toEqual({ ok: true });
    expect((await getItem(db, cId))?.offList).toBe(true);
    expect(await updateItem(db, cId, { ...good, name: "פסטה", amount: "0", want: "3", min: "2" })).toEqual({ ok: true });
    expect((await getItem(db, cId))?.offList).toBe(false);
    // Editing an uncounted item (a new note) keeps it off; turning counting on decides again.
    const u = await addItem(db, { ...good, name: "מלח", counted: "no" });
    const uId = u.ok ? u.item.id : "";
    await setState(db, uId, "out");
    await setOnList(db, uId, false);
    expect(await updateItem(db, uId, { ...good, name: "מלח", counted: "no", note: "גס" })).toEqual({ ok: true });
    expect((await getItem(db, uId))?.offList).toBe(true);
    expect(await updateItem(db, uId, { ...good, name: "מלח", amount: "5" })).toEqual({ ok: true });
    expect((await getItem(db, uId))?.offList).toBe(false);
  });
  it("addToList sets need-now (and keeps it when tapped twice), and nothing for the rate", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    await addToList(db, id);
    await addToList(db, id);
    expect((await getItem(db, id))?.needNow).toBe(true);
    expect(await db.repo("inventory-uses").list()).toHaveLength(0);
  });
  it("dismissSuggestion hides it for 7 days", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    await dismissSuggestion(db, id, new Date("2026-12-04T08:00:00Z"));
    expect((await getItem(db, id))?.hiddenUntil).toBe("2026-12-11T08:00:00.000Z");
    await dismissSuggestion(db, "nope");
  });
  it("undoSuggestion takes the item off the list or shows the suggestion again", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "5" });
    const id = a.ok ? a.item.id : "";
    await addToList(db, id, "x");
    await undoSuggestion(db, id, "add", "me@x.com");
    expect(await getItem(db, id)).toMatchObject({ needNow: false, offList: false, addedBy: "" });
    await undoSuggestion(db, id, "add");
    await undoSuggestion(db, "nope", "add");
    await dismissSuggestion(db, id);
    await undoSuggestion(db, id, "dismiss");
    expect((await getItem(db, id))?.hiddenUntil).toBeNull();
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
    await setOnList(db, id, true, "me", me, t0);
    await logUse(db, id, t0);
    await logUse(db, id, after(5));
    const before = await listItemsWithLastUse(db);
    const result = await deleteItemsWithUndo(db, [id, id, "", "missing"], me, me, t0);
    expect(result).toMatchObject({ count: 1, text: "נמחק: חלב" });
    expect(await listItems(db)).toEqual([]);
    expect(await db.repo<Use>(USES_COLLECTION).list()).toEqual([]);
    expect(await undoDelete(db, result.undoId, me, me, after(8))).toEqual({ restored: true, taken: [] });
    expect(await listItemsWithLastUse(db)).toEqual(before);
    expect(await db.repo<Use>(USES_COLLECTION).list()).toHaveLength(2);
    // One undo per record.
    expect((await undoDelete(db, result.undoId, me, me, after(9))).restored).toBe(false);
  });
  it("undoes a bulk delete as a whole, and counts it in the text", async () => {
    const db = getDb();
    for (const name of ["א", "ב", "ג"]) await addItem(db, { ...good, name });
    const ids = (await listItems(db)).map((i) => i.id);
    const result = await deleteItemsWithUndo(db, ids, me, me, t0);
    expect(result).toMatchObject({ count: 3, text: "נמחקו 3 פריטים" });
    expect(await undoDelete(db, result.undoId, me, me, after(1))).toEqual({ restored: true, taken: [] });
    expect((await listItems(db)).map((i) => i.id).sort()).toEqual([...ids].sort());
  });
  it("skips an item whose name was added again, and its uses", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "Nutella נוטלה" });
    const b = await addItem(db, { ...good, name: "חלב" });
    const aId = a.ok ? a.item.id : "";
    await logUse(db, aId, t0);
    const result = await deleteItemsWithUndo(db, [aId, b.ok ? b.item.id : ""], me, me, t0);
    await addItem(db, { ...good, name: "  nutella  נוטלה " });
    expect(await undoDelete(db, result.undoId, me, me, after(1))).toEqual({ restored: true, taken: ["Nutella נוטלה"] });
    expect((await listItems(db)).map((i) => i.name).sort()).toEqual(["חלב", "  nutella  נוטלה ".trim()].sort());
    expect(await db.repo<Use>(USES_COLLECTION).list()).toEqual([]);
  });
  it("restores nothing when the only item's name is taken", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "חלב" });
    const result = await deleteItemsWithUndo(db, [a.ok ? a.item.id : ""], me, me, t0);
    await addItem(db, { ...good, name: "חלב" });
    expect(await undoDelete(db, result.undoId, me, me, after(1))).toEqual({ restored: false, taken: ["חלב"] });
    expect(await listItems(db)).toHaveLength(1);
  });
  it("words the skipped names", () => {
    expect(undoTakenText([])).toBe("");
    expect(undoTakenText(["חלב"])).toBe("כבר במלאי: חלב");
    expect(undoTakenText(["חלב", "ביצים"])).toBe("כבר במלאי: חלב, ביצים");
  });
  it("nothing to delete gives no undo", async () => {
    expect(await deleteItemsWithUndo(getDb(), ["nope"], me, me, t0)).toEqual({ count: 0, text: "", undoId: "" });
  });
  it("refuses another person, an unknown id and a late undo", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const result = await deleteItemsWithUndo(db, [a.ok ? a.item.id : ""], me, me, t0);
    expect((await undoDelete(db, result.undoId, "b@x.com", "", after(1))).restored).toBe(false);
    expect((await undoDelete(db, "unknown", me, me, after(1))).restored).toBe(false);
    expect((await undoDelete(db, result.undoId, me, me, after(31))).restored).toBe(false);
    expect(await listItems(db)).toEqual([]);
    // The late undo used up the record.
    expect((await undoDelete(db, result.undoId, me, me, after(2))).restored).toBe(false);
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
    expect(fromStored(base)).toEqual({ ...base, category: "אחר", unit: "יח׳", want: 1, min: 1, counted: true, state: "have", needNow: false, offList: false, hiddenUntil: null, storeId: "", note: "", checked: false, addedBy: "" });
    // Items saved before "צריך" go on the list exactly as before: below "want".
    expect(fromStored({ ...base, want: 3 })).toMatchObject({ want: 3, min: 3 });
    expect(fromStored({ ...base, want: 3, min: 1, offList: true })).toMatchObject({ want: 3, min: 1, offList: true });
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
  it("parseListMode: count, bought, else view", () => {
    expect(parseListMode("count")).toBe("count");
    expect(parseListMode("bought")).toBe("bought");
    expect(parseListMode("x")).toBe("view");
    expect(parseListMode(undefined)).toBe("view");
  });
  it("needsBuying: need-now, or low when counted, or not יש when not counted", () => {
    expect(needsBuying(item("1"))).toBe(false);
    expect(needsBuying(item("1", { needNow: true }))).toBe(true);
    expect(needsBuying(item("1", { amount: 0 }))).toBe(true);
    expect(needsBuying(item("1", { counted: false, amount: 0 }))).toBe(false);
    expect(needsBuying(item("1", { counted: false, state: "soon" }))).toBe(true);
    expect(needsBuying(item("1", { counted: false, state: "out" }))).toBe(true);
    expect(lowItems([item("1", { counted: false, state: "out" }), item("2")]).map((i) => i.id)).toEqual(["1"]);
    // צריך 2, משלימים עד 5: on the list below 2 only.
    expect(needsBuying(item("1", { amount: 2, min: 2, want: 5 }))).toBe(false);
    expect(needsBuying(item("1", { amount: 1, min: 2, want: 5 }))).toBe(true);
    // Taken off by hand.
    expect(needsBuying(item("1", { amount: 0, offList: true }))).toBe(false);
    expect(needsBuying(item("1", { counted: false, state: "out", offList: true }))).toBe(false);
    expect(needsBuying(item("1", { needNow: true, offList: true }))).toBe(true);
  });
  it("missingText, buyAmount, chipText, chipLow", () => {
    expect(missingText(item("1", { amount: 0, want: 2 }))).toBe("לקנות\u00a02" + " יח׳");
    expect(missingText(item("1", { amount: 1, min: 2, want: 4, unit: "ק״ג" }))).toBe("לקנות\u00a03\u00a0ק״ג");
    expect(missingText(item("1"))).toBe("");
    expect(missingText(item("1", { counted: false, state: "out" }))).toBe("");
    // On the list by hand with nothing missing: one step.
    expect(missingText(item("1", { needNow: true, unit: "גרם" }))).toBe("לקנות\u00a0100\u00a0גרם");
    expect(buyAmount({ amount: 1, want: 4, unit: "יח׳" })).toBe(3);
    expect(buyAmount({ amount: 9, want: 4, unit: "יח׳" })).toBe(1);
    expect(chipText(item("1", { amount: 6, min: 1, want: 2 }))).toBe("6 יח׳ · צריך 1 יח׳");
    expect(chipText(item("1", { amount: 0, min: 1, want: 2 }))).toBe("0 יח׳ · צריך 1 יח׳");
    expect(chipText(item("1", { amount: 250, min: 100, want: 500, unit: "גרם" }))).toBe("250 גרם · צריך 100 גרם");
    expect(chipText(item("1", { counted: false, state: "soon" }))).toBe("נגמר בקרוב");
    expect(chipLow(item("1", { amount: 1, want: 2 }))).toBe(true);
    expect(chipLow(item("1"))).toBe(false);
    expect(chipLow(item("1", { counted: false, state: "out" }))).toBe(true);
    expect(chipLow(item("1", { counted: false }))).toBe(false);
  });
  it("rowChipText: the amount with its unit, or the state", () => {
    expect(rowChipText(item("1", { amount: 1, want: 1 }))).toBe("1 יח׳");
    expect(rowChipText(item("1", { amount: 12 }))).toBe("12 יח׳");
    expect(rowChipText(item("1", { amount: 1500, unit: "גרם" }))).toBe("1,500 גרם");
    expect(rowChipText(item("1", { amount: 0, want: 2, unit: "ק״ג" }))).toBe("0 ק״ג");
    expect(rowChipText(item("1", { counted: false, state: "soon" }))).toBe("נגמר בקרוב");
    expect(rowChipText(item("1", { counted: false }))).toBe("יש");
  });
  it("chipTone: rose on the list, sage יש, ochre נגמר בקרוב, else plain", () => {
    expect(chipTone(item("1"))).toBe("plain");
    expect(chipTone(item("1", { amount: 0 }))).toBe("list");
    expect(chipTone(item("1", { needNow: true }))).toBe("list");
    expect(chipTone(item("1", { counted: false }))).toBe("have");
    expect(chipTone(item("1", { counted: false, state: "soon" }))).toBe("list");
    expect(chipTone(item("1", { counted: false, state: "soon", offList: true }))).toBe("soon");
  });
  it("emptyListText tells an empty pantry from an all-in-stock one", () => {
    expect(emptyListText(0)).toEqual({ title: "המלאי ריק", hint: "מוסיפים פריטים כדי שנדע מה חסר." });
    expect(emptyListText(3)).toEqual({ title: "אין מה לקנות", hint: "" });
    expect(EMPTY_PANTRY_TEXT).toBe("להוסיף מה יש במטבח");
  });
  it("subText: place, on the list or what we need, days left", () => {
    expect(subText(item("1"), undefined)).toBe("מקרר · צריך\u00a01" + " יח׳");
    expect(subText(item("1", { amount: 0, want: 1 }), undefined)).toBe("מקרר · ברשימה · לקנות\u00a01" + " יח׳");
    expect(subText(item("1", { amount: 2 }), 1)).toBe("מקרר · צריך\u00a01 יח׳ · ייגמר בעוד ~2 ימים");
    expect(subText(item("1", { counted: false }), 1)).toBe("מקרר");
    expect(subText(item("1", { counted: false, state: "out" }), 1)).toBe("מקרר · ברשימה");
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
  it("setOnList and addToList remember who, and clear the tick", async () => {
    const db = getDb();
    const a = await addItem(db, good);
    const id = a.ok ? a.item.id : "";
    await db.repo<Item>("inventory").update(id, { checked: true });
    await setOnList(db, id, true, "דנה");
    expect(await getItem(db, id)).toMatchObject({ needNow: true, addedBy: "דנה", checked: false });
    await db.repo<Item>("inventory").update(id, { checked: true });
    await setOnList(db, id, false);
    expect(await getItem(db, id)).toMatchObject({ needNow: false, checked: false });
    await addToList(db, id, "רון");
    expect(await getItem(db, id)).toMatchObject({ needNow: true, addedBy: "רון" });
    await addToList(db, id);
    expect(await getItem(db, id)).toMatchObject({ addedBy: "" });
  });
});

describe("קניתי", () => {
  const at = new Date("2026-12-12T10:00:00Z");
  const add = async (input: Record<string, string>) => {
    const r = await addItem(getDb(), { ...good, ...input });
    return r.ok ? r.item.id : "";
  };
  it("adds what was bought, sets יש, takes items off the list, and undoes", async () => {
    const db = getDb();
    const milk = await add({ name: "חלב", unit: "ליטר", amount: "1", min: "2", want: "3" });
    const salt = await add({ name: "מלח", counted: "no" });
    await setState(db, salt, "out");
    const extra = await add({ name: "קפה", amount: "1" });
    await setOnList(db, extra, true);
    await db.repo<Item>("inventory").update(milk, { checked: true });
    const r = await addBought(db, [{ id: milk, qty: "2,5" }, { id: salt, qty: "junk" }, { id: extra, qty: "0" }, { id: milk, qty: "9" }, { id: "nope", qty: "1" }], "a@x", "a@x", at);
    expect(r).toMatchObject({ ok: true, count: 3 });
    expect(await getItem(db, milk)).toMatchObject({ amount: 3.5, needNow: false, offList: false, checked: false });
    expect(await getItem(db, salt)).toMatchObject({ state: "have" });
    expect(await getItem(db, extra)).toMatchObject({ amount: 1, needNow: false });
    expect(await countLow(db)).toBe(0);
    const undoId = r.ok ? r.undoId : "";
    expect(await undoBought(db, undoId, "b@x", at)).toBe(false);
    // Changed since: left alone.
    await setAmount(db, extra, 7);
    expect(await undoBought(db, undoId, "a@x", new Date(at.getTime() + 5000))).toBe(true);
    expect(await getItem(db, milk)).toMatchObject({ amount: 1, checked: true });
    expect(await getItem(db, salt)).toMatchObject({ state: "out" });
    expect(await getItem(db, extra)).toMatchObject({ amount: 7 });
    expect(await undoBought(db, undoId, "a@x", at)).toBe(false);
    expect(await db.repo(BOUGHT_UNDO).list()).toHaveLength(0);
  });
  it("a name not in the pantry becomes a new counted item, and undo removes it", async () => {
    const db = getDb();
    const milk = await add({ name: "חלב", amount: "1" });
    const r = await addBought(
      db,
      [
        { id: "new-0", qty: "4", name: "אבוקדו" },
        { id: "new-1", qty: "9", name: " אבוקדו " },
        { id: "new-2", qty: "1,5", name: "חלב" },
        { id: milk, qty: "1" },
        { id: "gone", qty: "1" },
      ],
      "a@x",
      "a@x",
      at,
    );
    expect(r).toMatchObject({ ok: true, count: 2 });
    const items = await listItems(db);
    const avocado = items.find((i) => i.name === "אבוקדו")!;
    expect(avocado).toMatchObject({ amount: 4, counted: true, category: "פירות וירקות", place: "מקרר" });
    expect(items.filter((i) => i.name === "אבוקדו")).toHaveLength(1);
    expect(await getItem(db, milk)).toMatchObject({ amount: 2.5 });
    const other = await addBought(db, [{ id: "new-0", qty: "1", name: "דבר מוזר" }], "a@x", "a@x", at);
    expect(other).toMatchObject({ ok: true, count: 1 });
    expect((await listItems(db)).find((i) => i.name === "דבר מוזר")).toMatchObject({ category: DEFAULT_CATEGORY });
    const undoId = r.ok ? r.undoId : "";
    await setAmount(db, avocado.id, 7);
    expect(await undoBought(db, undoId, "a@x", new Date(at.getTime() + 5000))).toBe(true);
    expect(await getItem(db, avocado.id)).toMatchObject({ amount: 7 });
    expect(await getItem(db, milk)).toMatchObject({ amount: 1 });
    // Untouched: it goes away.
    const again = await addBought(db, [{ id: "new-0", qty: "2", name: "תפוז" }], "a@x", "a@x", at);
    expect(await undoBought(db, again.ok ? again.undoId : "", "a@x", new Date(at.getTime() + 5000))).toBe(true);
    expect((await listItems(db)).some((i) => i.name === "תפוז")).toBe(false);
  });
  it("a name that cannot be saved is skipped; undo copes with a deleted item and an old record", async () => {
    const db = getDb();
    expect(await addBought(db, [{ id: "new-0", qty: "1", name: "א".repeat(200) }], "a@x", "a@x", at)).toEqual({ ok: true, count: 0, undoId: "" });
    const r = await addBought(db, [{ id: "new-0", qty: "1", name: "תפוז" }], "a@x", "a@x", at);
    const orange = (await listItems(db)).find((i) => i.name === "תפוז")!;
    await deleteItem(db, orange.id);
    expect(await undoBought(db, r.ok ? r.undoId : "", "a@x", at)).toBe(true);
    const old = await db.repo(BOUGHT_UNDO).create({ by: "a@x", createdAt: at.toISOString(), items: [] });
    expect(await undoBought(db, old.id, "a@x", at)).toBe(true);
  });
  it("a new name with a bad amount saves nothing", async () => {
    const db = getDb();
    expect(await addBought(db, [{ id: "new-0", qty: "x", name: "אבוקדו" }], "a@x")).toEqual({ ok: false, badId: "new-0" });
    expect((await listItems(db)).some((i) => i.name === "אבוקדו")).toBe(false);
  });
  it("caps at the maximum and refuses a bad amount without saving anything", async () => {
    const db = getDb();
    const rice = await add({ name: "אורז", amount: "9998" });
    const pasta = await add({ name: "פסטה", amount: "0" });
    expect(await addBought(db, [{ id: pasta, qty: "2" }, { id: rice, qty: "-1" }], "a@x")).toEqual({ ok: false, badId: rice });
    expect((await getItem(db, pasta))?.amount).toBe(0);
    await addBought(db, [{ id: rice, qty: "5" }], "a@x");
    expect((await getItem(db, rice))?.amount).toBe(9999);
  });
  it("nothing bought gives no undo; a late undo does nothing", async () => {
    const db = getDb();
    expect(await addBought(db, [], "a@x")).toEqual({ ok: true, count: 0, undoId: "" });
    const id = await add({ name: "חלב", amount: "0" });
    const r = await addBought(db, [{ id, qty: "1" }], "a@x", "", at);
    expect(await undoBought(db, r.ok ? r.undoId : "", "a@x", new Date(at.getTime() + 60_000))).toBe(false);
    expect((await getItem(db, id))?.amount).toBe(1);
    expect(await undoBought(db, "nope", "a@x")).toBe(false);
  });
  it("an old undo record is cleared on the next save", async () => {
    const db = getDb();
    const id = await add({ name: "קמח", amount: "0" });
    const old = await addBought(db, [{ id, qty: "1" }], "a@x", "", at);
    const later = new Date(at.getTime() + 2 * 60 * 60 * 1000);
    const fresh = await addBought(db, [{ id, qty: "1" }], "a@x", "", later);
    const left = (await db.repo<{ id: string }>(BOUGHT_UNDO).list()).map((r) => r.id);
    expect(left).not.toContain(old.ok ? old.undoId : "");
    expect(left).toContain(fresh.ok ? fresh.undoId : "");
  });
  it("skips an item deleted while saving", async () => {
    const db = getDb();
    const id = await add({ name: "חלב", amount: "0" });
    // The item is gone by the time we write it.
    const gone = Object.assign(Object.create(db), {
      repo: (name: string) => {
        const repo = db.repo(name);
        return name === "inventory" ? Object.assign(Object.create(repo), { mutate: async () => undefined }) : repo;
      },
    }) as typeof db;
    expect(await addBought(gone, [{ id, qty: "1" }], "a@x")).toEqual({ ok: true, count: 0, undoId: "" });
  });
  it("boughtText", () => {
    expect(boughtText(1)).toBe("פריט אחד עודכן במלאי");
    expect(boughtText(4)).toBe("4 פריטים עודכנו במלאי");
  });
});
