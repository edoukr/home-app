import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import { addExpense, deleteExpense, updateExpense } from "@/lib/expenses";
import {
  ACTION_TEXT,
  BATCH,
  COLLECTION,
  PAGE_SIZE,
  changeText,
  emptyHistory,
  expenseChanges,
  expenseLabel,
  loadHistory,
  parseSection,
  recordEvent,
  sourceName,
  type AuditEvent,
  type EventInput,
} from "./audit";

const NOW = new Date("2026-12-05T10:00:00Z");
const base: EventInput = { section: "expenses", action: "add", entityId: "e1", label: "חלב · ₪10", actor: "a@x.com", source: "ידני" };
const events = (db: Db) => db.repo<AuditEvent>(COLLECTION).list();

describe("recordEvent", () => {
  it("stores the event with time and clipped text", async () => {
    const db = createMemoryDb();
    expect(await recordEvent(db, { ...base, label: "x".repeat(300), changes: [{ field: "note", from: "y".repeat(300), to: "b" }] }, NOW)).toBe(true);
    const [e] = await events(db);
    expect(e.at).toBe(NOW.toISOString());
    expect(e.label).toHaveLength(200);
    expect(e.changes[0].from).toHaveLength(200);
    await recordEvent(db, base, NOW);
    expect((await events(db)).some((x) => x.changes.length === 0)).toBe(true);
  });
  it("never throws when the write fails", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { repo: () => ({ create: async () => Promise.reject(new Error("down")) }) } as unknown as Db;
    expect(await recordEvent(db, base, NOW)).toBe(false);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("expense helpers", () => {
  const a = { amount: 24000, category: "בית" as const, date: "2026-12-01", paidBy: "a@x.com", note: "" };
  it("names sources", () => {
    expect(sourceName(undefined)).toBe("ידני");
    expect(sourceName("manual")).toBe("ידני");
    expect(sourceName("riseup")).toBe("רייזאפ");
    expect(sourceName("gmail")).toBe("Gmail");
  });
  it("labels with the note, or the category", () => {
    expect(expenseLabel({ ...a, note: "חלב" })).toBe("חלב · ₪240");
    expect(expenseLabel(a)).toBe("בית · ₪240");
  });
  it("lists only what changed", () => {
    expect(expenseChanges(a, a)).toEqual([]);
    const changes = expenseChanges(a, { amount: 20400, category: "רכב", date: "2026-12-02", paidBy: "b@x.com", note: "דלק" });
    expect(changes.map((c) => c.field)).toEqual(["amount", "category", "date", "payer", "note"]);
    expect(changes[0]).toEqual({ field: "amount", from: "₪240", to: "₪204" });
    expect(changes[2]).toEqual({ field: "date", from: "01/12/2026", to: "02/12/2026" });
    expect(changes[4]).toEqual({ field: "note", from: "—", to: "דלק" });
  });
  it("writes change text", () => {
    expect(changeText({ field: "amount", from: "₪240", to: "₪204" })).toBe("סכום: ₪240 ← ₪204");
    expect(changeText({ field: "other", from: "a", to: "b" })).toBe("other: a ← b");
    expect(changeText({ field: "payer", from: "a", to: "b" })).toBe("משלם: a ← b");
    expect(changeText({ field: "payer", from: "a@x.com", to: "b@x.com" }, (x) => x.split("@")[0])).toBe("משלם: a ← b");
  });
  it("parses the section", () => {
    expect(parseSection("expenses")).toBe("expenses");
    expect(parseSection("x")).toBe("");
    expect(parseSection(undefined)).toBe("");
  });
});

describe("expense actions write events", () => {
  it("add, edit, delete", async () => {
    const db = createMemoryDb();
    const added = await addExpense(db, "a@x.com", { amount: "240", category: "בית", note: "חשמל" }, NOW, "riseup");
    if (!added.ok) throw new Error("add failed");
    const id = added.expense.id;
    await updateExpense(db, id, { amount: "204", category: "בית", note: "חשמל" }, NOW, "b@x.com");
    await updateExpense(db, id, { amount: "204", category: "בית", note: "חשמל" }, NOW, "b@x.com");
    await deleteExpense(db, id, "b@x.com", NOW);
    await deleteExpense(db, id, "b@x.com", NOW);
    const all = (await events(db)).sort((x, y) => x.action.localeCompare(y.action));
    expect(all.map((e) => [e.action, e.actor, e.source])).toEqual([
      ["add", "a@x.com", "רייזאפ"],
      ["delete", "b@x.com", "ידני"],
      ["edit", "b@x.com", "ידני"],
    ]);
    expect(all[2].changes).toEqual([{ field: "amount", from: "₪240", to: "₪204" }]);
  });
  it("an audit failure does not fail the action", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const real = createMemoryDb();
    const db: Db = {
      repo: (c) => (c === COLLECTION ? ({ create: async () => Promise.reject(new Error("x")) } as never) : real.repo(c)),
    };
    expect((await addExpense(db, "a@x.com", { amount: "5", category: "בית" }, NOW)).ok).toBe(true);
    log.mockRestore();
  });
});

describe("emptyHistory", () => {
  it("says nothing was found when a filter is on", () => {
    expect(emptyHistory({ section: "", q: " zzz " })).toMatchObject({ title: "לא נמצאו פעולות ל״zzz״", filtered: true });
    expect(emptyHistory({ section: "expenses", q: "" })).toMatchObject({ title: "לא נמצאו פעולות", filtered: true });
  });
  it("says nothing was logged yet when there is no filter", () => {
    expect(emptyHistory({ section: "", q: "  " })).toEqual({ title: "אין פעולות", hint: "כל הוספה, שינוי ומחיקה יירשמו כאן.", filtered: false });
  });
});

describe("loadHistory", () => {
  async function seed(db: Db, n: number, extra: Partial<AuditEvent> = {}) {
    const repo = db.repo<AuditEvent>(COLLECTION);
    for (let i = 0; i < n; i++) {
      await repo.create({
        section: "expenses",
        action: "add",
        entityId: `e${i}`,
        label: `פריט ${i}`,
        changes: [],
        actor: "a@x.com",
        source: "ידני",
        at: new Date(NOW.getTime() - i * 60_000).toISOString(),
        ...extra,
      });
    }
  }

  it("groups by day, newest first, with names and times", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("a@x.com", { name: "עדו כהן" });
    const repo = db.repo<AuditEvent>(COLLECTION);
    const at = (iso: string) => ({ section: "expenses" as const, entityId: "e", changes: [], source: "ידני", at: iso });
    await repo.create({ ...at("2026-12-05T08:30:00Z"), action: "edit", label: "חלב", actor: "a@x.com", changes: [{ field: "amount", from: "₪240", to: "₪204" }] });
    await repo.create({ ...at("2026-12-04T08:30:00Z"), action: "add", label: "לחם", actor: "RiseUp", source: "RiseUp" });
    await repo.create({ ...at("2026-12-01T08:30:00Z"), action: "delete", label: "ישן", actor: "zed@x.com" });
    const view = await loadHistory(db, {}, "", NOW);
    expect(view.days.map((d) => d.label)).toEqual(["היום", "אתמול", "יום שלישי, 1 בדצמבר"]);
    expect(view.days[0].rows[0]).toMatchObject({ what: "שינוי", time: "10:30", section: "הוצאות", changes: ["סכום: ₪240 ← ₪204"] });
    expect(view.days[1].rows[0].source).toBe("רייזאפ"); // old events were written "RiseUp"
    for (const row of view.days.flatMap((d) => d.rows)) expect(row).not.toHaveProperty("who");
    expect(view.next).toBe("");
  });

  it("filters by section, person and text", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("a@x.com", { name: "עדו" });
    await seed(db, 2);
    await seed(db, 1, { actor: "RiseUp", source: "RiseUp", label: "בנק", at: "2026-12-05T09:00:00Z" });
    expect((await loadHistory(db, { section: "expenses" }, "", NOW)).days[0].rows).toHaveLength(3);
    expect((await loadHistory(db, { section: "nope" }, "", NOW)).filter.section).toBe("");
    expect((await loadHistory(db, { q: "עדו" }, "", NOW)).days).toEqual([]); // names are not searchable
    expect((await loadHistory(db, { q: " בנק " }, "", NOW)).days[0].rows).toHaveLength(1);
    expect((await loadHistory(db, { q: "אין כזה" }, "", NOW)).days).toEqual([]);
    await db.repo<AuditEvent>(COLLECTION).create({
      section: "expenses", action: "edit", entityId: "z", label: "משהו", actor: "a@x.com", source: "ידני",
      at: "2026-12-05T09:30:00Z", changes: [{ field: "amount", from: "₪240", to: "₪204" }],
    });
    expect((await loadHistory(db, { q: "₪204" }, "", NOW)).days[0].rows).toHaveLength(1);
  });

  it("shows a payer change with first names (the one name PRODUCT.md allows)", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("a@x.com", { name: "עדו כהן" });
    await seed(db, 1, { action: "edit", changes: [{ field: "payer", from: "a@x.com", to: "zed@x.com" }] });
    const view = await loadHistory(db, {}, "", NOW);
    expect(view.days[0].rows[0].changes).toEqual(["משלם: עדו ← zed"]);
  });

  it("pages by cursor, 50 per page, across database batches", async () => {
    const db = createMemoryDb();
    await seed(db, BATCH + 60);
    const first = await loadHistory(db, {}, "", NOW);
    expect(first.days.flatMap((d) => d.rows)).toHaveLength(PAGE_SIZE);
    expect(first.next).not.toBe("");
    let cursor = first.next;
    let total = PAGE_SIZE;
    for (let guard = 0; cursor && guard < 10; guard++) {
      const page = await loadHistory(db, {}, cursor, NOW);
      total += page.days.flatMap((d) => d.rows).length;
      cursor = page.next;
    }
    expect(total).toBe(BATCH + 60);
  });

  it("keeps reading batches to fill a filtered page", async () => {
    const db = createMemoryDb();
    await seed(db, BATCH + 5, { actor: "RiseUp" });
    await seed(db, 3, { actor: "b@x.com", at: "2026-01-01T00:00:00Z", label: "נדיר" });
    const view = await loadHistory(db, { q: "נדיר" }, "", NOW);
    expect(view.days.flatMap((d) => d.rows)).toHaveLength(3);
  });
});

describe("ACTION_TEXT", () => {
  it("uses gender-free nouns, not verbs that assume who acted", () => {
    expect(ACTION_TEXT.add).toBe("הוספה");
    expect(ACTION_TEXT.quantity).toBe("שינוי כמות");
    for (const text of Object.values(ACTION_TEXT)) {
      expect(text).not.toMatch(/(^| )(הוסיף|שינה|מחק|סימן|חידש|הסיר|ביטל|חיבר|ניתק)( |$)/);
    }
  });
});
