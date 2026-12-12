import { describe, expect, it, vi } from "vitest";
import { BATCH_MS, COLLECTION, loadHistory, recordBatched, type AuditEvent, type EventInput } from "./audit";
import { choreChanges, itemChanges, itemSnapshot, logTap, type ItemFields } from "./audit-inventory";
import { loadAllItems } from "./audit-items";
import { addChore, deleteChore, markDone, undoDone, undoToday, updateChore, type Chore } from "./chores";
import type { Db } from "@/lib/db";
import { createMemoryDb } from "@/lib/db/memory";
import {
  addItem,
  addToList,
  adjustHave,
  adjustWant,
  cycleState,
  deleteItem,
  haveAll,
  toggleNeedNow,
  updateItem,
  type Item,
} from "./inventory";
import { addToShopping, finishShopping, setLineChecked } from "./shopping";
import { addStore } from "./stores";

const T0 = new Date("2026-12-05T10:00:00Z");
const at = (seconds: number) => new Date(T0.getTime() + seconds * 1000);
const A = "a@x.com";
const events = async (db: Db) => (await db.repo<AuditEvent>(COLLECTION).list({ orderBy: { field: "at" } })) as AuditEvent[];

const milk = { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "2", want: "3" };

async function newItem(db: Db, over: Record<string, string> = {}) {
  const r = await addItem(db, { ...milk, ...over }, T0, "דנה", A);
  if (!r.ok) throw new Error("item");
  return r.item;
}

describe("recordBatched", () => {
  type One = EventInput & { changes: [{ field: string; from: string; to: string }] };
  const input = (to: string, over: Partial<Omit<EventInput, "changes">> = {}): One => ({
    section: "inventory",
    action: "quantity",
    entityId: "i1",
    label: "חלב",
    changes: [{ field: "have", from: "2", to }],
    actor: A,
    source: "ידני",
    ...over,
  });

  it("merges taps within 2 minutes into one event: first before, last after", async () => {
    const db = createMemoryDb();
    await recordBatched(db, input("3"), at(0));
    await recordBatched(db, { ...input("4"), changes: [{ field: "have", from: "3", to: "4" }] }, at(30));
    await recordBatched(db, { ...input("5"), changes: [{ field: "have", from: "4", to: "5" }] }, at(100));
    const all = await events(db);
    expect(all).toHaveLength(1);
    expect(all[0].changes).toEqual([{ field: "have", from: "2", to: "5" }]);
    expect(all[0].at).toBe(at(100).toISOString());
  });

  it("starts a new event after 2 minutes, for another person, item, field or action", async () => {
    const db = createMemoryDb();
    await recordBatched(db, input("3"), at(0));
    await recordBatched(db, input("3"), at(BATCH_MS / 1000 + 1));
    await recordBatched(db, input("3", { actor: "b@x.com" }), at(BATCH_MS / 1000 + 2));
    await recordBatched(db, input("3", { entityId: "i2" }), at(BATCH_MS / 1000 + 3));
    await recordBatched(db, { ...input("3"), changes: [{ field: "want", from: "2", to: "3" }] }, at(BATCH_MS / 1000 + 4));
    await recordBatched(db, input("3", { action: "edit" }), at(BATCH_MS / 1000 + 5));
    await recordBatched(db, input("3", { section: "chores" }), at(BATCH_MS / 1000 + 6));
    expect(await events(db)).toHaveLength(7);
  });

  it("does not merge into an event with several changes", async () => {
    const db = createMemoryDb();
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "inventory",
      action: "quantity",
      entityId: "i1",
      label: "חלב",
      changes: [
        { field: "have", from: "1", to: "2" },
        { field: "want", from: "1", to: "2" },
      ],
      actor: A,
      source: "ידני",
      at: at(0).toISOString(),
    });
    await recordBatched(db, input("3"), at(10));
    expect(await events(db)).toHaveLength(2);
  });

  it("removes the event when the value is back where it started", async () => {
    const db = createMemoryDb();
    await recordBatched(db, input("3"), at(0));
    await recordBatched(db, { ...input("2"), changes: [{ field: "have", from: "3", to: "2" }] }, at(10));
    expect(await events(db)).toHaveLength(0);
  });

  it("never throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { repo: () => ({ list: async () => Promise.reject(new Error("down")) }) } as unknown as Db;
    expect(await recordBatched(db, input("3"), at(0))).toBe(false);
    spy.mockRestore();
  });
});

describe("logTap", () => {
  it("does nothing without a person or without a change", async () => {
    const db = createMemoryDb();
    const e = { section: "inventory", id: "i1", name: "חלב" } as const;
    await logTap(db, "", e, "have", 1, 2);
    await logTap(db, A, e, "have", 2, 2);
    expect(await events(db)).toHaveLength(0);
  });
});

describe("itemChanges / itemSnapshot / choreChanges", () => {
  const f: ItemFields = { name: "חלב", place: "מקרר", category: "אחר", unit: "יח׳", want: 3, amount: 1, counted: true, price: null, note: "", store: "" };

  it("lists only what changed", () => {
    expect(itemChanges(f, f)).toEqual([]);
    expect(itemChanges(f, { ...f, name: "שמנת", place: "מזווה", category: "אפייה", unit: "ליטר", amount: 2, want: 4, store: "שופרסל", price: 790, note: "3%" }).map((c) => c.field)).toEqual([
      "name",
      "place",
      "category",
      "unit",
      "have",
      "want",
      "store",
      "price",
      "note",
    ]);
    expect(itemChanges({ ...f, price: 790, note: "3%", store: "ש" }, f).map((c) => `${c.field}:${c.from}>${c.to}`)).toEqual(["store:ש>—", "price:₪7.90>—", "note:3%>—"]);
  });

  it("ignores amounts while not counted, and reports the switch", () => {
    expect(itemChanges(f, { ...f, counted: false, amount: 0, want: 1 })).toEqual([{ field: "counted", from: "כן", to: "לא" }]);
  });

  it("snapshot has quantity, category, store and place", () => {
    const item = { ...f, id: "1", counted: true, state: "have", storeId: "", store: "" } as unknown as Item;
    expect(itemSnapshot(item, [])).toEqual({ quantity: "1 מתוך 3 יח׳".replace(" יח׳", ""), category: "אחר", store: "בלי חנות", place: "מקרר" });
  });

  it("chore changes", () => {
    const c = { name: "כלים", intervalDays: 7, effort: "small", minutes: null, weekday: null } as Chore;
    expect(choreChanges(c, c)).toEqual([]);
    expect(choreChanges(c, { ...c, name: "רצפה", intervalDays: 3, effort: "heavy", minutes: 10, weekday: 2 }).map((x) => `${x.field}:${x.to}`)).toEqual([
      "name:רצפה",
      "interval:3",
      "effort:גדולה",
      "minutes:10",
      "weekday:שלישי",
    ]);
    expect(choreChanges({ ...c, minutes: 10, weekday: 2 }, c).map((x) => x.to)).toEqual(["—", "—"]);
  });
});

describe("inventory events", () => {
  it("add, edit and delete", async () => {
    const db = createMemoryDb();
    const shop = await addStore(db, { name: "שופרסל", kind: "חנות", categories: [], isProjectDefault: false });
    if (!shop.ok) throw new Error("store");
    const item = await newItem(db);
    expect(await updateItem(db, item.id, { ...milk, amount: "2", want: "4", storeId: shop.store.id }, A, at(10))).toEqual({ ok: true });
    // Nothing changed: no event. Not signed in: no event.
    await updateItem(db, item.id, { ...milk, amount: "2", want: "4", storeId: shop.store.id }, A, at(20));
    await updateItem(db, item.id, { ...milk, want: "5", storeId: shop.store.id }, "", at(30));
    expect(await updateItem(db, "nope", milk, A)).toEqual({ ok: false, notFound: true });
    expect(await updateItem(db, item.id, { name: "" }, A)).toMatchObject({ ok: false });
    await deleteItem(db, item.id, A, at(40));
    const all = await events(db);
    expect(all.map((e) => e.action)).toEqual(["add", "edit", "delete"]);
    expect(all[1].changes).toEqual([
      { field: "want", from: "3", to: "4" },
      { field: "store", from: "—", to: "שופרסל" },
    ]);
    expect(all[2]).toMatchObject({ label: "חלב", snapshot: { quantity: "2 מתוך 5", store: "שופרסל" }, actor: A });
  });

  it("an uncounted item keeps its amounts on edit", async () => {
    const db = createMemoryDb();
    const item = await newItem(db, { counted: "no" });
    expect(await updateItem(db, item.id, { ...milk, counted: "no", note: "x" }, A, at(5))).toEqual({ ok: true });
    expect((await events(db)).map((e) => e.changes.map((c) => c.field))).toEqual([[], ["note"]]);
  });

  it("delete without a person writes nothing", async () => {
    const db = createMemoryDb();
    const item = await newItem(db);
    await deleteItem(db, item.id);
    await deleteItem(db, "gone", A);
    expect((await events(db)).map((e) => e.action)).toEqual(["add"]);
  });

  it("quantity taps in 2 minutes are one event; a missing item is ignored", async () => {
    const db = createMemoryDb();
    const item = await newItem(db);
    await adjustHave(db, item.id, -1, at(1), A);
    await adjustHave(db, item.id, -1, at(5), A);
    await adjustHave(db, item.id, 1, at(9), "");
    await adjustHave(db, "gone", 1, at(9), A);
    await adjustWant(db, item.id, 1, A, at(10));
    await adjustWant(db, item.id, 1, A, at(12));
    await adjustWant(db, "gone", 1, A, at(12));
    await adjustHave(db, item.id, -1, at(20), A);
    const q = (await events(db)).filter((e) => e.action === "quantity");
    expect(q.map((e) => e.changes)).toEqual([
      [{ field: "want", from: "3", to: "5" }],
      [{ field: "have", from: "2", to: "0" }],
    ]);
  });

  it("no event when a tap changes nothing", async () => {
    const db = createMemoryDb();
    const item = await newItem(db, { amount: "0" });
    await adjustHave(db, item.id, -1, at(1), A);
    const u = await newItem(db, { counted: "no" });
    await adjustHave(db, u.id, 1, at(2), A);
    expect((await events(db)).map((e) => e.action)).toEqual(["add", "add"]);
  });

  it("haveAll, list, unlist, addToList, state cycle", async () => {
    const db = createMemoryDb();
    const item = await newItem(db);
    await haveAll(db, item.id, A, at(1));
    await haveAll(db, item.id, A, at(2));
    await haveAll(db, "gone", A);
    await toggleNeedNow(db, item.id, "דנה", A, at(3));
    await toggleNeedNow(db, item.id, "דנה", A, at(4));
    await toggleNeedNow(db, "gone", "דנה", A);
    await addToList(db, item.id, "דנה", A, at(5));
    await addToList(db, "gone", "דנה", A);
    const salt = await newItem(db, { name: "מלח", counted: "no" });
    await cycleState(db, salt.id, A, at(6));
    await cycleState(db, salt.id, A, at(7));
    await cycleState(db, salt.id, A, at(8));
    await cycleState(db, item.id, A, at(9));
    await cycleState(db, "gone", A);
    const rest = (await events(db)).filter((e) => e.action !== "add");
    expect(rest.map((e) => `${e.label}:${e.action}`)).toEqual([
      "חלב:restock",
      "חלב:restock",
      "חלב:list",
      "חלב:unlist",
      "חלב:list",
      "מלח:low",
      "מלח:low",
      "מלח:restock",
    ]);
    expect(rest[0].changes).toEqual([{ field: "have", from: "2", to: "3" }]);
    expect(rest[1].changes).toEqual([]);
    expect(rest[5].changes).toEqual([{ field: "state", from: "יש", to: "נגמר בקרוב" }]);
  });
});

describe("shopping events", () => {
  it("tick and untick items, project items and one-offs", async () => {
    const db = createMemoryDb();
    const item = await newItem(db);
    await addToShopping(db, "נורות", "דנה", at(1), A);
    await addToShopping(db, "נורות", "דנה", at(2), A);
    await addToShopping(db, "חלב", "דנה", at(3), A);
    const one = (await db.repo<{ id: string; name: string }>("shopping-oneoffs").list())[0];
    const project = await db.repo("project-items").create({ projectId: "p", kind: "buy", text: "צבע", price: null, done: false, checked: false, createdAt: "x" });
    await setLineChecked(db, `i:${item.id}`, true, A, at(4));
    await setLineChecked(db, `i:${item.id}`, true, A, at(5));
    await setLineChecked(db, `i:${item.id}`, false, A, at(6));
    await setLineChecked(db, `o:${one.id}`, true, A, at(7));
    await setLineChecked(db, `p:${project.id}`, true, A, at(8));
    await setLineChecked(db, "i:nope", true, A);
    await setLineChecked(db, "x:1", true, A);
    await setLineChecked(db, `i:${item.id}`, true, "", at(9));
    const rest = (await events(db)).filter((e) => e.action !== "add");
    expect(rest.map((e) => `${e.label}:${e.action}`)).toEqual(["נורות:list", "חלב:tick", "חלב:untick", "נורות:tick", "צבע:tick"]);
  });

  it("finishing shopping logs a restock per item", async () => {
    const db = createMemoryDb();
    const a = await newItem(db);
    const b = await newItem(db, { name: "מלח", counted: "no" });
    const c = await newItem(db, { name: "קמח", amount: "5", want: "1" });
    await db.repo<Item>("inventory").update(b.id, { state: "out" });
    await db.repo<Item>("inventory").update(c.id, { needNow: true });
    for (const i of [a, b, c]) await setLineChecked(db, `i:${i.id}`, true, A);
    const r = await finishShopping(db, { storeId: "", amount: "", paidBy: A }, at(50));
    expect(r.ok).toBe(true);
    const restocks = (await events(db)).filter((e) => e.action === "restock");
    expect(restocks.map((e) => `${e.label}:${e.changes.map((x) => `${x.from}>${x.to}`)}`).sort()).toEqual(["חלב:2>3", "מלח:נגמר>יש", "קמח:"].sort());
  });
});

describe("chore events", () => {
  const input = { name: "כלים", intervalDays: "7", effort: "small", minutes: "" };

  it("add, edit, done, undo, delete", async () => {
    const db = createMemoryDb();
    const added = await addChore(db, input, T0.getTime(), A);
    if (!added.ok || !("chore" in added)) throw new Error("chore");
    const id = added.chore.id;
    expect(await updateChore(db, id, { ...input, intervalDays: "3" }, A)).toMatchObject({ ok: true });
    await updateChore(db, id, { ...input, intervalDays: "3" }, A);
    expect(await updateChore(db, "gone", input, A)).toEqual({ ok: false, notFound: true });
    const done = await markDone(db, id, A, T0.getTime() + 1000);
    await undoDone(db, id, done!.logId, done!.previous, A);
    await undoDone(db, id, "nope", null, A);
    await markDone(db, id, A, T0.getTime() + 2000);
    expect(await undoToday(db, id, T0.getTime() + 3000, A)).toBe(true);
    await markDone(db, id, "", T0.getTime() + 4000);
    // Deleted meanwhile: the undo has nothing to log.
    const late = await markDone(db, id, A, T0.getTime() + 5000);
    await db.repo("chores").delete(id);
    // `late` is the log made without a name, so this undo has no actor (one by A would leave it alone).
    await undoDone(db, id, late!.logId, late!.previous);
    await db.repo("chores").set(id, { ...added.chore });
    await markDone(db, id, A, T0.getTime() + 6000);
    await db.repo("chores").delete(id);
    expect(await undoToday(db, id, T0.getTime() + 7000, A)).toBe(true);
    await db.repo("chores").set(id, { ...added.chore });
    await deleteChore(db, id, A);
    await deleteChore(db, "gone", A);
    await deleteChore(db, "gone");
    const all = await events(db);
    expect(all.map((e) => `${e.section}:${e.action}`)).toEqual(["chores:add", "chores:edit", "chores:done", "chores:undone", "chores:done", "chores:undone", "chores:done", "chores:delete"]);
    expect(all[1].changes).toEqual([{ field: "interval", from: "7", to: "3" }]);
  });
});

describe("history and the full list", () => {
  it("the history shows the new sections; the full list has removed items", async () => {
    const db = createMemoryDb();
    await db.repo("users").set(A, { name: "עדו כהן" });
    const shop = await addStore(db, { name: "שופרסל", kind: "חנות", categories: ["מוצרי חלב וביצים"], isProjectDefault: false });
    if (!shop.ok) throw new Error("store");
    const keep = await newItem(db);
    await newItem(db, { name: "ביצים", category: "אחר" });
    const gone = await newItem(db, { name: "גבינה" });
    const gone2 = await newItem(db, { name: "יוגורט", counted: "no" });
    await adjustHave(db, keep.id, -1, at(1), A);
    await deleteItem(db, gone.id, A, at(2));
    await deleteItem(db, gone2.id, A, at(3));
    // Same name added and removed twice: the latest removal counts, and a live item is never listed as removed.
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "inventory",
      action: "delete",
      entityId: gone.id,
      label: "גבינה",
      changes: [],
      snapshot: { quantity: "ישן", category: "אחר", store: "בלי חנות", place: "מקרר" },
      actor: A,
      source: "ידני",
      at: "2020-01-01T00:00:00.000Z",
    });
    // A delete with no snapshot cannot be shown.
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "inventory",
      action: "delete",
      entityId: "old",
      label: "ישן",
      changes: [],
      actor: A,
      source: "ידני",
      at: at(4).toISOString(),
    });
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "inventory",
      action: "delete",
      entityId: keep.id,
      label: "חלב",
      changes: [],
      snapshot: { quantity: "x", category: "אחר", store: "x", place: "x" },
      actor: A,
      source: "ידני",
      at: at(4).toISOString(),
    });

    const history = await loadHistory(db, { section: "inventory" }, "", at(100));
    expect(history.days[0].rows.map((r) => `${r.what}:${r.label}`)).toContain("מחק:גבינה");
    expect(history.days[0].rows[history.days[0].rows.length - 1].section).toBe("מלאי וקניות");

    const all = await loadAllItems(db);
    expect(all.rows.map((r) => `${r.name}:${r.removed}`)).toEqual(["ביצים:false", "חלב:false", "גבינה:true", "יוגורט:true"]);
    expect(all.rows[1]).toMatchObject({ quantity: "1 מתוך 3", category: "מוצרי חלב וביצים", store: "שופרסל" });
    expect(all.rows[2]).toMatchObject({ quantity: "2 מתוך 3", store: "שופרסל" });
    expect(all.count).toBe(4);

    expect((await loadAllItems(db, { status: "removed" })).count).toBe(2);
    expect((await loadAllItems(db, { status: "active" })).rows.map((r) => r.name)).toEqual(["ביצים", "חלב"]);
    expect((await loadAllItems(db, { q: " גבי " })).rows.map((r) => r.name)).toEqual(["גבינה"]);
    expect((await loadAllItems(db, { category: "מוצרי חלב וביצים" })).count).toBe(3);
    expect((await loadAllItems(db, { category: "nope", store: "nope", status: "nope" })).filter).toEqual({ q: "", category: "", store: "", status: "" });
    expect((await loadAllItems(db, { store: "שופרסל" })).count).toBe(3);
    expect((await loadAllItems(db, { store: "בלי חנות" })).rows.map((r) => r.name)).toEqual(["ביצים"]);
    expect((await loadAllItems(db)).stores).toEqual(["שופרסל", "בלי חנות"]);
  });
});
