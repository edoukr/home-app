import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, getItem, type Item } from "@/lib/inventory";
import { addProject, addProjectItem, listProjectItems } from "@/lib/projects";
import {
  addStore,
  categoriesText,
  categoryDefaults,
  categoryStore,
  deleteStore,
  effectiveStore,
  explicitStore,
  getStore,
  groupByStore,
  ERRORS,
  isKind,
  isSender,
  normalizeName,
  parseSenders,
  storeVersion,
  senderAddress,
  sendersText,
  storeForSender,
  listStores,
  normalizeWebsite,
  projectDefaultStore,
  projectItemStore,
  releasePatch,
  sortStores,
  storeLabel,
  storeLine,
  storeTags,
  ownerNote,
  sendersCount,
  watchedStores,
  updateStore,
  validateStore,
  type Store,
} from "./stores";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const store = (id: string, o: Partial<Store> = {}): Store => ({
  id,
  name: id,
  kind: "חנות",
  website: "",
  note: "",
  categories: [],
  isProjectDefault: false,
  senders: [],
  createdAt: "2026-12-04T08:00:00.000Z",
  ...o,
});

describe("validateStore", () => {
  it("accepts a name and a kind", () => {
    expect(validateStore({ name: " ירקן ", kind: "חנות" })).toEqual({
      ok: true,
      value: { name: "ירקן", kind: "חנות", website: "", note: "", categories: [], isProjectDefault: false, senders: [] },
    });
  });
  it("accepts every field, orders categories and drops repeats", () => {
    expect(
      validateStore({ name: "א", kind: "אונליין", website: "shop.co.il", note: " הערה ", categories: ["אפייה", "פירות וירקות", "אפייה"], isProjectDefault: true, senders: " A@Shop.co.il,\n@shop.co.il; a@shop.co.il " }),
    ).toEqual({
      ok: true,
      value: { name: "א", kind: "אונליין", website: "https://shop.co.il/", note: "הערה", categories: ["פירות וירקות", "אפייה"], isProjectDefault: true, senders: ["a@shop.co.il", "@shop.co.il"] },
    });
  });
  it("reports every bad field", () => {
    const r = validateStore({ name: " ", kind: "x", website: "nope", note: "x".repeat(301), categories: ["x"], senders: "nope" });
    expect(Object.keys((r as { errors: object }).errors).sort()).toEqual(["categories", "kind", "name", "note", "senders", "website"]);
  });
  it("treats missing input as empty", () => {
    expect(validateStore({})).toMatchObject({ ok: false, errors: { name: expect.any(String), kind: expect.any(String) } });
  });
  it("rejects a name that is too long", () => {
    expect(validateStore({ name: "a".repeat(61), kind: "חנות" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
  });
  it("names are unique, ignoring case and spaces", () => {
    const others = [store("1", { name: "Mega" })];
    expect(validateStore({ name: " mega ", kind: "חנות" }, others)).toMatchObject({ ok: false, errors: { name: expect.stringContaining("כבר יש") } });
    expect(validateStore({ name: "אחר", kind: "חנות" }, others)).toMatchObject({ ok: true });
  });
});

describe("helpers", () => {
  it("isKind", () => {
    expect(isKind("חנות")).toBe(true);
    expect(isKind("אונליין")).toBe(true);
    expect(isKind("x")).toBe(false);
  });
  it("normalizeWebsite", () => {
    expect(normalizeWebsite("https://a.co.il/x")).toBe("https://a.co.il/x");
    expect(normalizeWebsite("HTTP://a.co")).toBe("http://a.co/");
    expect(normalizeWebsite("a.co.il")).toBe("https://a.co.il/");
    expect(normalizeWebsite("localhost")).toBeUndefined();
    expect(normalizeWebsite("a b.com")).toBeUndefined();
    expect(normalizeWebsite(`https://a.com/${"x".repeat(200)}`)).toBeUndefined();
  });
  it("sortStores puts branch numbers in number order", () => {
    const names = ["שופרסל סניף 12", "שופרסל סניף 3", "שופרסל סניף 1"];
    expect(sortStores(names.map((name, i) => store(String(i), { name }))).map((s) => s.name)).toEqual(["שופרסל סניף 1", "שופרסל סניף 3", "שופרסל סניף 12"]);
  });

  it("sortStores by name", () => {
    expect(sortStores([store("2", { name: "ב" }), store("1", { name: "ב" }), store("3", { name: "א" })]).map((s) => s.id)).toEqual(["3", "1", "2"]);
  });
  it("releasePatch", () => {
    const s = store("1", { categories: ["אפייה", "שימורים"], isProjectDefault: true });
    expect(releasePatch(s, ["אפייה"], false)).toEqual({ categories: ["שימורים"] });
    expect(releasePatch(s, [], true)).toEqual({ isProjectDefault: false });
    expect(releasePatch(s, ["אפייה", "שימורים"], true)).toEqual({ categories: [], isProjectDefault: false });
    expect(releasePatch(s, ["קפה ותה"], false)).toBeUndefined();
    expect(releasePatch(store("2"), [], true)).toBeUndefined();
  });
  it("categoriesText", () => {
    expect(categoriesText(store("1"))).toBe("אין קטגוריות");
    expect(categoriesText(store("1", { categories: ["אפייה", "שימורים"] }))).toBe("אפייה, שימורים");
  });
  it("storeTags show only what is not the default", () => {
    expect(storeTags(store("1"))).toEqual([]);
    expect(storeTags(store("1", { kind: "אונליין" }))).toEqual(["אונליין"]);
    expect(storeTags(store("1", { isProjectDefault: true }))).toEqual(["ברירת מחדל לפרויקטים"]);
    expect(storeTags(store("1", { kind: "אונליין", isProjectDefault: true }))).toEqual(["אונליין", "ברירת מחדל לפרויקטים"]);
  });
  it("storeLine: categories, then senders", () => {
    expect(storeLine(store("1"))).toBe("אין קטגוריות");
    expect(storeLine(store("1", { categories: ["אפייה"], senders: ["a@b.com", "c.com"] }))).toBe("אפייה · מייל: 2 שולחים");
  });
  it("ownerNote names the owner, and who loses it once ticked", () => {
    expect(ownerNote(undefined, false)).toBe("");
    expect(ownerNote(undefined, true)).toBe("");
    expect(ownerNote("יוחננוף", false)).toBe("עכשיו: יוחננוף");
    expect(ownerNote("יוחננוף", true)).toBe("יעבור לכאן מיוחננוף");
  });
});

describe("senders summary", () => {
  it("sendersCount", () => {
    expect(sendersCount(store("1"))).toBe("");
    expect(sendersCount(store("1", { senders: ["a@b.com"] }))).toBe("מייל: שולח אחד");
    expect(sendersCount(store("1", { senders: ["a@b.com", "@c.com"] }))).toBe("מייל: 2 שולחים");
  });
  it("watchedStores keeps stores with senders, by name", () => {
    const list = [store("1", { name: "ת", senders: ["a@b.com"] }), store("2", { name: "א" }), store("3", { name: "ב", senders: ["@c.com"] })];
    expect(watchedStores(list).map((s) => s.id)).toEqual(["3", "1"]);
  });
});

describe("effective store", () => {
  const veg = store("veg", { name: "ירקן", categories: ["פירות וירקות"] });
  const hw = store("hw", { name: "חומרי בניין", isProjectDefault: true });
  const stores = [veg, hw];
  const it1 = (o: Partial<{ storeId: string; store: string; category: string }> = {}) => ({ storeId: "", store: "", category: "אחר" as const, ...o }) as Parameters<typeof effectiveStore>[0];

  it("category default, then none", () => {
    expect(categoryStore("פירות וירקות", stores)).toBe(veg);
    expect(categoryStore("אחר", stores)).toBeUndefined();
    expect(effectiveStore(it1({ category: "פירות וירקות" }), stores)).toBe(veg);
    expect(effectiveStore(it1(), stores)).toBeUndefined();
  });
  it("the store set on the item wins", () => {
    expect(effectiveStore(it1({ storeId: "hw", category: "פירות וירקות" }), stores)).toBe(hw);
  });
  it("a deleted store falls back", () => {
    expect(effectiveStore(it1({ storeId: "gone", category: "פירות וירקות" }), stores)).toBe(veg);
    expect(effectiveStore(it1({ storeId: "gone" }), stores)).toBeUndefined();
  });
  it("an old text store that matches a name counts as set", () => {
    expect(explicitStore(it1({ store: " ירקן " }), stores)).toBe(veg);
    expect(explicitStore(it1({ store: "אחר" }), stores)).toBeUndefined();
    expect(explicitStore(it1(), stores)).toBeUndefined();
    expect(effectiveStore(it1({ store: "חומרי בניין", category: "פירות וירקות" }), stores)).toBe(hw);
  });
  it("storeLabel keeps an unmatched old text", () => {
    expect(storeLabel(it1({ storeId: "hw" }), stores)).toBe("חומרי בניין");
    expect(storeLabel(it1({ store: "שוק" }), stores)).toBe("שוק");
    expect(storeLabel(it1({ store: "שוק", category: "פירות וירקות" }), stores)).toBe("שוק");
    expect(storeLabel(it1({ category: "פירות וירקות" }), stores)).toBe("ירקן");
    expect(storeLabel(it1(), stores)).toBe("");
  });
  it("categoryDefaults", () => {
    expect(categoryDefaults(stores)).toEqual({ "פירות וירקות": "ירקן" });
  });
  it("project items: the one set, else the project default", () => {
    expect(projectDefaultStore(stores)).toBe(hw);
    expect(projectDefaultStore([veg])).toBeUndefined();
    expect(projectItemStore({ storeId: "veg" }, stores)).toBe(veg);
    expect(projectItemStore({ storeId: "" }, stores)).toBe(hw);
    expect(projectItemStore({ storeId: "gone" }, stores)).toBe(hw);
    expect(projectItemStore({ storeId: "" }, [veg])).toBeUndefined();
  });
});

describe("storage", () => {
  it("adds, lists sorted and gets", async () => {
    const db = getDb();
    const b = await addStore(db, { name: "ב", kind: "חנות" });
    const a = await addStore(db, { name: "א", kind: "אונליין", website: "a.co.il" });
    if (!a.ok || !b.ok) throw new Error("expected ok");
    expect((await listStores(db)).map((s) => s.name)).toEqual(["א", "ב"]);
    expect(await getStore(db, a.store.id)).toMatchObject({ website: "https://a.co.il/", kind: "אונליין" });
    expect(await getStore(db, "nope")).toBeUndefined();
    expect(await addStore(db, { name: "א", kind: "חנות" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
  });

  it("a category (and the project default) belongs to one store: the last one wins", async () => {
    const db = getDb();
    const a = await addStore(db, { name: "א", kind: "חנות", categories: ["אפייה", "שימורים"], isProjectDefault: true });
    if (!a.ok) throw new Error("expected ok");
    const b = await addStore(db, { name: "ב", kind: "חנות", categories: ["אפייה"], isProjectDefault: true });
    if (!b.ok) throw new Error("expected ok");
    expect(await getStore(db, a.store.id)).toMatchObject({ categories: ["שימורים"], isProjectDefault: false });
    expect(await getStore(db, b.store.id)).toMatchObject({ categories: ["אפייה"], isProjectDefault: true });

    expect(await updateStore(db, a.store.id, { name: "א", kind: "חנות", categories: ["אפייה", "שימורים"] })).toEqual({ ok: true });
    expect(await getStore(db, a.store.id)).toMatchObject({ categories: ["אפייה", "שימורים"], isProjectDefault: false });
    expect(await getStore(db, b.store.id)).toMatchObject({ categories: [], isProjectDefault: true });
  });

  it("names are normalized: inner spaces collapse and count as the same name", async () => {
    const db = getDb();
    expect(normalizeName("  שופרסל \n  דיל ")).toBe("שופרסל דיל");
    expect(validateStore({ name: "  שופרסל   דיל ", kind: "חנות" })).toMatchObject({ ok: true, value: { name: "שופרסל דיל" } });
    const a = await addStore(db, { name: "שופרסל   דיל", kind: "חנות" });
    expect(a).toMatchObject({ ok: true, store: { name: "שופרסל דיל" } });
    expect(await addStore(db, { name: " שופרסל  דיל ", kind: "חנות" })).toMatchObject({ ok: false, errors: { name: ERRORS.nameTaken } });
  });

  it("refuses a save from a form opened before someone else saved", async () => {
    const db = getDb();
    const a = await addStore(db, { name: "א", kind: "חנות" }, new Date("2026-12-04T08:00:00Z"));
    if (!a.ok) throw new Error("expected ok");
    const opened = storeVersion(a.store);
    expect(opened).toBe(a.store.createdAt);
    expect(await updateStore(db, a.store.id, { name: "א חדש", kind: "חנות" }, "", new Date("2026-12-04T09:00:00Z"), opened)).toEqual({ ok: true });
    const after = (await getStore(db, a.store.id))!;
    expect(storeVersion(after)).toBe("2026-12-04T09:00:00.000Z");
    expect(await updateStore(db, a.store.id, { name: "א", kind: "חנות", note: "n" }, "", new Date(), opened)).toEqual({ ok: false, stale: true });
    expect((await getStore(db, a.store.id))!.name).toBe("א חדש");
    expect(await updateStore(db, a.store.id, { name: "א", kind: "חנות" }, "", new Date(), storeVersion(after))).toEqual({ ok: true });
  });

  it("taking a category over bumps the version of the store that lost it", async () => {
    const db = getDb();
    const a = await addStore(db, { name: "א", kind: "חנות", categories: ["אפייה"] }, new Date("2026-12-04T08:00:00Z"));
    if (!a.ok) throw new Error("expected ok");
    await addStore(db, { name: "ב", kind: "חנות", categories: ["אפייה"] }, new Date("2026-12-04T10:00:00Z"));
    expect(storeVersion((await getStore(db, a.store.id))!)).toBe("2026-12-04T10:00:00.000Z");
  });

  it("updates, keeping its own name, and reports problems", async () => {
    const db = getDb();
    const a = await addStore(db, { name: "א", kind: "חנות" });
    const b = await addStore(db, { name: "ב", kind: "חנות" });
    if (!a.ok || !b.ok) throw new Error("expected ok");
    expect(await updateStore(db, "nope", { name: "x", kind: "חנות" })).toEqual({ ok: false, notFound: true });
    expect(await updateStore(db, a.store.id, { name: "ב", kind: "חנות" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(await updateStore(db, a.store.id, { name: "א", kind: "אונליין", note: "n" })).toEqual({ ok: true });
    expect(await getStore(db, a.store.id)).toMatchObject({ kind: "אונליין", note: "n" });
  });

  it("deleting a store sends its items and project items back to the defaults", async () => {
    const db = getDb();
    const s = await addStore(db, { name: "א", kind: "חנות", categories: ["אפייה"] });
    const other = await addStore(db, { name: "ב", kind: "חנות" });
    if (!s.ok || !other.ok) throw new Error("expected ok");
    const item = await addItem(db, { name: "קמח", place: "מזווה", category: "אפייה", amount: "1", storeId: s.store.id });
    const keep = await addItem(db, { name: "סוכר", place: "מזווה", category: "אפייה", amount: "1", storeId: other.store.id });
    const p = await addProject(db, { name: "מדף", status: "בעבודה" });
    if (!item.ok || !keep.ok || !p.ok) throw new Error("expected ok");
    await addProjectItem(db, p.project.id, "buy", { text: "ברגים", storeId: s.store.id });

    await deleteStore(db, s.store.id);
    expect(await getStore(db, s.store.id)).toBeUndefined();
    expect((await getItem(db, item.item.id))?.storeId).toBe("");
    expect((await getItem(db, keep.item.id))?.storeId).toBe(other.store.id);
    expect((await listProjectItems(db, p.project.id))[0].storeId).toBe("");
  });
});

describe("groupByStore", () => {
  const mk = (id: string, o: Partial<Item> = {}): Item => ({
    id, name: id, place: "מזווה", category: "אחר", amount: 1, unit: "יח׳", want: 1, min: o.min ?? o.want ?? 1, offList: false, counted: true, state: "have", needNow: false,
    hiddenUntil: null, store: "", storeId: "", price: null, note: "", checked: false, addedBy: "", createdAt: "x", ...o,
  });
  const st = (id: string, name: string, categories: Store["categories"] = []): Store => ({
    id, name, kind: "חנות", website: "", note: "", categories, isProjectDefault: false, senders: [], createdAt: "x",
  });
  it("groups by store name, items with no store last, empty stores left out", () => {
    const stores = [st("b", "ירקן", ["פירות וירקות"]), st("a", "שופרסל"), st("c", "ריק")];
    const groups = groupByStore(
      [mk("z"), mk("y", { storeId: "a" }), mk("x", { category: "פירות וירקות" }), mk("w", { storeId: "a" })],
      stores,
    );
    expect(groups.map((g) => [g.key, g.label, g.items.map((i) => i.id)])).toEqual([
      ["b", "ירקן", ["x"]],
      ["a", "שופרסל", ["w", "y"]],
      ["", "בלי חנות", ["z"]],
    ]);
  });
  it("equal names keep a stable order", () => {
    const groups = groupByStore([mk("2", { name: "א" }), mk("1", { name: "א" })], []);
    expect(groups[0].items.map((i) => i.id)).toEqual(["1", "2"]);
  });
  it("is empty with no items", () => {
    expect(groupByStore([], [st("a", "שופרסל")])).toEqual([]);
  });
});

describe("senders", () => {
  it("parses, lowercases and drops repeats and blanks", () => {
    expect(parseSenders(" A@b.com,, @C.com\n a@b.com ")).toEqual(["a@b.com", "@c.com"]);
    expect(parseSenders("")).toEqual([]);
  });
  it("checks the shape", () => {
    for (const ok of ["a@b.com", "@b.co.il", "x.y+z@b.co"]) expect(isSender(ok)).toBe(true);
    for (const bad of ["a", "a@b", "@b", "a b@c.com", "a@@b.com", "b.com"]) expect(isSender(bad)).toBe(false);
  });
  it("limits to 10 and reports bad ones", () => {
    const many = Array.from({ length: 11 }, (_, i) => `a${i}@b.com`).join(",");
    expect(validateStore({ name: "א", kind: "חנות", senders: many })).toMatchObject({ ok: false, errors: { senders: ERRORS.sendersTooMany } });
    const ten = many.split(",").slice(0, 10).join(",");
    expect(validateStore({ name: "א", kind: "חנות", senders: ten }).ok).toBe(true);
    expect(validateStore({ name: "א", kind: "חנות", senders: "oops" })).toMatchObject({ ok: false, errors: { senders: ERRORS.sendersInvalid } });
  });
  it("shows senders one per line", () => {
    expect(sendersText(["a@b.com", "@c.com"])).toBe("a@b.com\n@c.com");
  });
  it("reads the address of a From header", () => {
    expect(senderAddress('"Shop" <Orders@Shop.com>')).toBe("orders@shop.com");
    expect(senderAddress(" Plain@Shop.com ")).toBe("plain@shop.com");
  });
  it("matches an exact email before a domain", () => {
    const domain = store("d", { senders: ["@shop.com"] });
    const exact = store("e", { senders: ["orders@shop.com"] });
    expect(storeForSender("Shop <orders@shop.com>", [domain, exact])?.id).toBe("e");
    expect(storeForSender("news@shop.com", [domain, exact])?.id).toBe("d");
    expect(storeForSender("news@other.com", [domain, exact])).toBeUndefined();
    expect(storeForSender("no address", [domain, exact])).toBeUndefined();
  });
  it("reads old stores without senders as empty", async () => {
    const db = getDb();
    const old = await db.repo<{ id: string; name: string; kind: string; website: string; note: string; categories: string[]; isProjectDefault: boolean; createdAt: string }>("stores").create({ name: "ישן", kind: "חנות", website: "", note: "", categories: [], isProjectDefault: false, createdAt: "x" });
    expect((await getStore(db, old.id))?.senders).toEqual([]);
    expect((await listStores(db))[0].senders).toEqual([]);
    const a = await addStore(db, { name: "חדש", kind: "חנות", senders: "a@b.com" });
    if (!a.ok) throw new Error("add");
    expect((await getStore(db, a.store.id))?.senders).toEqual(["a@b.com"]);
    expect(await getStore(db, "missing")).toBeUndefined();
  });
});
