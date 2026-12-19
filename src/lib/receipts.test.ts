import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { BankTransaction } from "@/lib/riseup";
import { addStore } from "@/lib/stores";
import { ingestMail } from "./mail-ingest";
import {
  closeAmount,
  findTransaction,
  listReceipts,
  matchReceipts,
  normalizeUnit,
  readModelReceipt,
  orphanReceipts,
  parseReceipt,
  type ReceiptModel,
  processReceipts,
  receiptForExpense,
  receiptForTransaction,
  sameOrder,
  sameStore,
  validateParsed,
  type ParsedReceipt,
  type Receipt,
} from "./receipts";

const good: ParsedReceipt = {
  store: "חישוק",
  date: "2026-12-03",
  total: 15000,
  items: [
    { name: "חלב", quantity: 2, unit: "ליטר", price: 1200 },
    { name: "לחם", quantity: 1, unit: "", price: null },
  ],
};

describe("validateParsed", () => {
  it("accepts a good receipt and cleans text", () => {
    expect(validateParsed({ ...good, store: " חישוק\u0000 " })?.store).toBe("חישוק");
    expect(validateParsed(good)).toEqual(good);
  });
  const bad: [string, unknown][] = [
    ["not an object", "x"],
    ["array", []],
    ["null", null],
    ["extra key", { ...good, run: "rm -rf" }],
    ["store type", { ...good, store: 1 }],
    ["bad date", { ...good, date: "2026-13-40" }],
    ["date type", { ...good, date: 5 }],
    ["total float", { ...good, total: 1.5 }],
    ["total zero", { ...good, total: 0 }],
    ["total huge", { ...good, total: 10 ** 12 }],
    ["items type", { ...good, items: "x" }],
    ["too many items", { ...good, items: Array.from({ length: 101 }, () => good.items[0]) }],
    ["item not object", { ...good, items: [1] }],
    ["item extra key", { ...good, items: [{ ...good.items[0], html: "<b>" }] }],
    ["item no name", { ...good, items: [{ ...good.items[0], name: " " }] }],
    ["item quantity type", { ...good, items: [{ ...good.items[0], quantity: "2" }] }],
    ["item quantity zero", { ...good, items: [{ ...good.items[0], quantity: 0 }] }],
    ["item quantity huge", { ...good, items: [{ ...good.items[0], quantity: 10000 }] }],
    ["item unit type", { ...good, items: [{ ...good.items[0], unit: 3 }] }],
    ["item unit unknown", { ...good, items: [{ ...good.items[0], unit: "קופסה" }] }],
    ["item price", { ...good, items: [{ ...good.items[0], price: -1 }] }],
  ];
  it.each(bad)("rejects %s", (_n, raw) => {
    expect(validateParsed(raw)).toBeUndefined();
  });
});

describe("normalizeUnit", () => {
  it.each<[unknown, string]>([
    ['ק"ג', "ק״ג"],
    ["ק״ג", "ק״ג"],
    ["קג", "ק״ג"],
    ["KG", "ק״ג"],
    ["גר'", "גרם"],
    ["גרם", "גרם"],
    ["ל'", "ליטר"],
    ['מ"ל', "מ״ל"],
    ["יחידות", "יח׳"],
    ["יח'", "יח׳"],
    ["קופסה", ""],
    ["", ""],
    [3, ""],
  ])("%j -> %j", (raw, unit) => expect(normalizeUnit(raw)).toBe(unit));
});

describe("readModelReceipt", () => {
  it("keeps a receipt whose lines need fixing: units, a credit line, extra keys, shekels", () => {
    const raw = {
      store: "עץ השדה",
      date: "2026-12-02",
      total: 286.9,
      items: [
        { name: "קולורבי", quantity: 0.88, unit: 'ק"ג', price: 1144, code: "ce-894120" },
        { name: "קרדיט ללקוח", quantity: 1, unit: "", price: -300 },
        { name: "גינגר", quantity: "250", unit: "גר", price: 15.5 },
        { name: "", quantity: 1, unit: "", price: 100 },
        { name: "ביצים", quantity: 0, unit: "", price: null },
        { name: "בצל ירוק", quantity: 1, unit: "קופסה" },
        "junk",
      ],
    };
    expect(readModelReceipt(raw)).toEqual({
      store: "עץ השדה",
      date: "2026-12-02",
      total: 28690,
      items: [
        { name: "קולורבי", quantity: 0.88, unit: "ק״ג", price: 1144 },
        { name: "גינגר", quantity: 250, unit: "גרם", price: 1550 },
        { name: "בצל ירוק", quantity: 1, unit: "", price: null },
      ],
    });
  });
  it("no store reads as empty, no items is fine, a string total in agorot works", () => {
    expect(readModelReceipt({ date: "2026-12-02", total: "15000" })).toEqual({ store: "", date: "2026-12-02", total: 15000, items: [] });
  });
  it.each<[string, unknown]>([
    ["not an object", "x"],
    ["no total", { store: "a", date: "2026-12-02", items: [] }],
    ["bad total", { store: "a", date: "2026-12-02", total: "abc", items: [] }],
    ["bad date", { store: "a", date: "02/12/2026", total: 100, items: [] }],
  ])("still refuses %s", (_, raw) => expect(readModelReceipt(raw)).toBeUndefined());
  it("keeps at most 100 lines", () => {
    const items = Array.from({ length: 120 }, (_, i) => ({ name: `פריט ${i}`, quantity: 1, unit: "", price: null }));
    expect(readModelReceipt({ store: "a", date: "2026-12-02", total: 100, items })?.items).toHaveLength(100);
  });
});

describe("parseReceipt", () => {
  it("passes the email only as text to the model", async () => {
    const model = vi.fn<ReceiptModel>(async () => good);
    expect(await parseReceipt(model, "UNIQUE-BODY")).toEqual(good);
    expect(model.mock.calls[0][1]).toBe("UNIQUE-BODY");
    expect(model.mock.calls[0][0]).not.toContain("UNIQUE-BODY");
  });
  it("is undefined when the model fails or returns junk", async () => {
    expect(await parseReceipt(async () => { throw new Error("x"); }, "t")).toBeUndefined();
    expect(await parseReceipt(async () => ({ hi: 1 }), "t")).toBeUndefined();
  });
});

describe("matching rules", () => {
  it("sameStore compares normalized names both ways", () => {
    expect(sameStore({ name: "חישוק" }, "חישוק בע״מ")).toBe(true);
    expect(sameStore({ name: "חישוק בע״מ" }, "חישוק")).toBe(true);
    expect(sameStore({ name: "חישוק" }, "סופר")).toBe(false);
    expect(sameStore({ name: "!!!" }, "!!!")).toBe(false);
    expect(sameStore({ name: "חישוק" }, "")).toBe(false);
  });
  it("closeAmount: 1% or ₪2", () => {
    expect(closeAmount(10000, 10200)).toBe(true);
    expect(closeAmount(10000, 10201)).toBe(false);
    expect(closeAmount(100000, 100999)).toBe(true);
    expect(closeAmount(100000, 102100)).toBe(false);
  });
  const tx = (o: Partial<BankTransaction>): BankTransaction => ({
    id: "t", date: "2026-12-03", businessName: "חישוק", amount: 15000, categoryLabel: "", category: "מכולת",
    installment: "", accountNickname: "", status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "", ...o,
  });
  it("findTransaction picks the closest date, then amount, and skips ignored and taken", () => {
    const store = { name: "חישוק" };
    const txs = [
      tx({ id: "far", date: "2026-12-06" }),
      tx({ id: "near-b", date: "2026-12-02", amount: 15010 }),
      tx({ id: "near-a", date: "2026-12-02", amount: 15000 }),
      tx({ id: "same-day-late", date: "2026-12-03", amount: 15100, status: "approved" }),
      tx({ id: "ignored", date: "2026-12-03", status: "ignored" }),
      tx({ id: "other", businessName: "סופר" }),
      tx({ id: "too-far", date: "2026-12-07" }),
      tx({ id: "taken", date: "2026-12-03" }),
    ];
    expect(findTransaction(good, store, txs, new Set(["taken"]))?.id).toBe("same-day-late");
    expect(findTransaction(good, store, txs.filter((t) => t.id !== "same-day-late"), new Set(["taken"]))?.id).toBe("near-a");
    expect(findTransaction(good, store, [tx({ id: "a", date: "2026-12-02" }), tx({ id: "b", date: "2026-12-02" })], new Set())?.id).toBe("a");
    expect(findTransaction(good, store, [tx({ id: "b", date: "2026-12-04" }), tx({ id: "a", date: "2026-12-04" })], new Set())?.id).toBe("a");
    expect(findTransaction(good, store, [tx({ id: "too-far", date: "2026-12-07" })], new Set())).toBeUndefined();
  });
  it("sameOrder needs parsed data, same store, total and date", () => {
    const r = (o: Partial<Receipt>) => ({ storeId: "s", parsed: good, ...o }) as Receipt;
    expect(sameOrder(r({}), r({}))).toBe(true);
    expect(sameOrder(r({}), r({ storeId: "x" }))).toBe(false);
    expect(sameOrder(r({}), r({ parsed: null }))).toBe(false);
    expect(sameOrder(r({ parsed: null }), r({}))).toBe(false);
  });
});

async function setup() {
  const db = createMemoryDb();
  const store = await addStore(db, { name: "חישוק", kind: "אונליין", senders: "orders@shop.com" });
  if (!store.ok) throw new Error("store");
  const send = (id: string, account = "me", messageId = `<${id}@x>`) =>
    ingestMail(db, { gmailId: id, messageId, account, from: "orders@shop.com", subject: "s", date: "2026-12-03T10:00:00Z", body: `body ${id}` }, new Date("2026-12-03T12:00:00Z"));
  const bank = (id: string, o: Partial<BankTransaction> = {}) =>
    db.repo<BankTransaction>("bank-transactions").set(id, {
      date: "2026-12-03", businessName: "חישוק בע״מ", amount: 15000, categoryLabel: "", category: "מכולת", installment: "",
      accountNickname: "", status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "", ...o,
    });
  return { db, store: store.store, send, bank };
}

describe("processReceipts", () => {
  it("parses, matches and attaches to the pending row", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    await bank("t1");
    const result = await processReceipts(db, async () => good);
    expect(result).toEqual({ parsed: 1, failed: 0, duplicates: 0, matched: 1 });
    const [r] = await listReceipts(db);
    expect(r).toMatchObject({ status: "matched", txId: "t1", parsed: good });
    expect((await receiptForTransaction(db, "t1"))?.id).toBe(r.id);
  });
  it("keeps an unmatched receipt for the next run, then matches it", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    expect(await processReceipts(db, async () => good)).toMatchObject({ parsed: 1, matched: 0 });
    expect((await listReceipts(db))[0].status).toBe("parsed");
    await bank("t1");
    expect(await processReceipts(db, undefined)).toMatchObject({ parsed: 0, matched: 1 });
  });
  it("marks unreadable emails failed", async () => {
    const { db, send } = await setup();
    await send("1");
    expect(await processReceipts(db, async () => ({ bad: 1 }))).toMatchObject({ failed: 1 });
    expect((await listReceipts(db))[0].status).toBe("failed");
  });
  it("reads a failed email once more: it may read now, else it stays failed for good", async () => {
    const { db, send } = await setup();
    await send("1");
    await send("2");
    await processReceipts(db, async () => ({ bad: 1 }));
    // The next run reads both again: one reads now, the other fails again and is not tried a third time.
    let calls = 0;
    const result = await processReceipts(db, async (_p, text) => {
      calls++;
      return text.includes("1") ? good : { bad: 1 };
    });
    expect(calls).toBe(2);
    expect(result).toMatchObject({ parsed: 1, failed: 1 });
    const byText = Object.fromEntries((await listReceipts(db)).map((r) => [r.text, r]));
    expect(byText["body 1"]).toMatchObject({ status: "parsed" });
    expect(byText["body 2"]).toMatchObject({ status: "failed", retried: true });
    const model = vi.fn<ReceiptModel>(async () => good);
    await processReceipts(db, model);
    expect(model).not.toHaveBeenCalled();
  });
  it("does nothing without a model", async () => {
    const { db, send } = await setup();
    await send("1");
    expect(await processReceipts(db, undefined)).toEqual({ parsed: 0, failed: 0, duplicates: 0, matched: 0 });
    expect((await listReceipts(db))[0].status).toBe("new");
  });
  it("one transaction gets one receipt; the same order twice is a duplicate", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    await send("2", "you", "<other@x>"); // no shared Message-ID: caught by store + total + date
    await bank("t1");
    expect(await processReceipts(db, async () => good)).toEqual({ parsed: 1, failed: 0, duplicates: 1, matched: 1 });
    const statuses = (await listReceipts(db)).map((r) => r.status).sort();
    expect(statuses).toEqual(["duplicate", "matched"]);
  });
  it("two different orders do not share a transaction", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    await send("2");
    await bank("t1");
    const totals = [good, { ...good, total: 15100 }];
    await processReceipts(db, async () => totals.shift());
    const matched = (await listReceipts(db)).filter((r) => r.status === "matched");
    expect(matched).toHaveLength(1);
  });
  it("skips a receipt whose store was deleted", async () => {
    const { db, send, bank, store } = await setup();
    await send("1");
    await bank("t1");
    await db.repo("stores").delete(store.id);
    expect(await processReceipts(db, async () => good)).toMatchObject({ parsed: 1, matched: 0 });
  });
});

describe("lookups", () => {
  it("finds the receipt of an expense made from the bank row", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    await bank("t1", { status: "approved", expenseId: "e1" });
    await processReceipts(db, async () => good);
    expect((await receiptForExpense(db, "e1"))?.status).toBe("matched");
    expect(await receiptForExpense(db, "nope")).toBeUndefined();
    expect(await receiptForTransaction(db, "nope")).toBeUndefined();
  });
  it("a match is written to the audit log", async () => {
    const { db, send, bank } = await setup();
    await send("1");
    await bank("t1", { status: "pending" });
    await processReceipts(db, async () => good);
    const events = await db.repo<{ id: string; actor: string; label: string }>("audit").list();
    expect(events.map((e) => e.actor)).toEqual(["Gmail"]);
    expect(events[0].label).toContain("קבלה צורפה");
  });
  it("matchReceipts with nothing open returns 0", async () => {
    expect(await matchReceipts(createMemoryDb())).toBe(0);
  });
  it("orphans are parsed receipts older than 7 days", async () => {
    const { db, send } = await setup();
    await send("1");
    await processReceipts(db, async () => good);
    expect(await orphanReceipts(db, new Date("2026-12-09T12:00:00Z"))).toHaveLength(0);
    expect(await orphanReceipts(db, new Date("2026-12-10T12:00:00Z"))).toHaveLength(1);
    vi.useFakeTimers({ now: new Date("2026-12-20T12:00:00Z"), toFake: ["Date"] });
    expect(await orphanReceipts(db)).toHaveLength(1);
    vi.useRealTimers();
  });
});
