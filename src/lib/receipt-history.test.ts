import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { createMemoryPhotoStore } from "@/lib/photo-store";
import type { Receipt } from "@/lib/receipts";
import { COLLECTION as AUDIT, type AuditEvent } from "@/lib/audit";
import { listMonthExpenses } from "@/lib/expenses";
import type { BankTransaction } from "@/lib/riseup";
import {
  addOrphanExpense,
  attachReceiptPhoto,
  dismissOrphan,
  findPhotoTransaction,
  fitsCharge,
  isOrphan,
  listOrphanReceipts,
  matchPhotoReceipts,
  orphanText,
  photoMoney,
  photoNotesByTransaction,
  COLLECTION,
  HISTORY_LIMIT,
  loadReceiptDetail,
  loadReceiptHistory,
  MAIL_STATUS,
  MAX_RECEIPT_PHOTO_BYTES,
  photoKey,
  photoReceiptHref,
  photoSummary,
  receiptHref,
  receiptPhotoFile,
  receiptPhotoUrl,
  recordPhotoReceipt,
  type PhotoReceipt,
  type PhotoReceiptLine,
} from "./receipt-history";

// 19/12/2026 07:40 in Israel.
const NOW = new Date("2026-12-19T05:40:00Z");

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const line = (over: Partial<PhotoReceiptLine>): PhotoReceiptLine => ({
  name: "חלב",
  quantity: 1,
  unit: "",
  price: null,
  outcome: "unknown",
  itemId: "",
  itemName: "",
  from: "",
  to: "",
  ...over,
});

const LINES: PhotoReceiptLine[] = [
  line({ name: "חלב תנובה 3%", quantity: 2, outcome: "restocked", itemId: "i1", itemName: "חלב", from: "0 יח׳", to: "2 יח׳" }),
  line({ name: "אורז", outcome: "restocked", itemId: "i2", itemName: "אורז", from: "נגמר", to: "יש" }),
  line({ name: "קמח", outcome: "full", itemId: "i3", itemName: "קמח", from: "5 יח׳", to: "5 יח׳" }),
  line({ name: "חלב", outcome: "repeat", itemId: "i1", itemName: "חלב", from: "0 יח׳", to: "0 יח׳" }),
  line({ name: "במבה" }),
  line({ name: "עגבניות", quantity: 0.5, unit: "ק״ג" }),
  line({ name: "פיתות", quantity: 3 }),
];

async function photoReceipt(over: Partial<Parameters<typeof recordPhotoReceipt>[1]> = {}, at: Date = new Date("2026-12-19T05:30:00Z")) {
  return recordPhotoReceipt(getDb(), { store: "שופרסל דיל", date: "2026-12-18", total: 8740, expenseId: "e1", lines: LINES, ...over }, at);
}

async function mail(over: Partial<Receipt> = {}): Promise<Receipt> {
  return getDb()
    .repo<Receipt>("receipts")
    .create({
      messageId: "m",
      gmailId: "g",
      account: "עדו",
      from: "shop@example.com",
      subject: "הזמנה",
      storeId: "",
      text: "",
      sentAt: "2026-12-18T08:00:00Z",
      status: "matched",
      parsed: { store: "ירקניה", date: "2026-12-17", total: 12050, items: [{ name: "תפוחים", quantity: 1, unit: "ק״ג", price: 900 }] },
      txId: "",
      receivedAt: "2026-12-18T08:05:00Z",
      ...over,
    });
}

describe("photoSummary", () => {
  it.each<[string, PhotoReceiptLine[], string]>([
    ["all kinds", LINES, "2 חזרו למלאי · פריט אחד כבר היה במלאי · 3 לא במלאי"],
    ["one of each", [LINES[0], LINES[2], LINES[4]], "פריט אחד חזר למלאי · פריט אחד כבר היה במלאי · פריט אחד לא במלאי"],
    ["many full", [LINES[2], LINES[2]], "2 כבר היו במלאי"],
    ["only a repeat", [LINES[3]], "בלי פריטים, רק הוצאה"],
    ["no lines", [], "בלי פריטים, רק הוצאה"],
  ])("%s", (_, lines, text) => expect(photoSummary(lines)).toBe(text));
});

describe("links", () => {
  it("builds the page and photo addresses", () => {
    expect(photoReceiptHref("a b")).toBe("/inventory/receipts/p-a%20b");
    expect(receiptHref("m-x")).toBe("/inventory/receipts/m-x");
    expect(receiptPhotoUrl("a b")).toBe("/api/receipts/a%20b/photo");
    expect(photoKey("x")).toBe("receipts/x.jpg");
  });
});

describe("attachReceiptPhoto / receiptPhotoFile", () => {
  const jpeg = new Uint8Array([1, 2, 3]);

  it("stores the photo once, right after saving", async () => {
    const db = getDb();
    const store = createMemoryPhotoStore();
    const id = await photoReceipt({}, NOW);
    expect(await receiptPhotoFile(db, store, id)).toBeUndefined();
    expect(await attachReceiptPhoto(db, store, id, jpeg, "image/JPEG; q=1", new Date(NOW.getTime() + 60_000))).toEqual({ ok: true });
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(id))?.photo).toBe(true);
    expect(await receiptPhotoFile(db, store, id)).toEqual({ bytes: jpeg, contentType: "image/jpeg" });
    // A second photo is refused.
    expect(await attachReceiptPhoto(db, store, id, jpeg, "image/png", NOW)).toEqual({ ok: false, status: 409 });
  });

  it("refuses other files, empty or too big photos, unknown and old receipts", async () => {
    const db = getDb();
    const store = createMemoryPhotoStore();
    const id = await photoReceipt({}, NOW);
    expect(await attachReceiptPhoto(db, store, id, jpeg, "text/plain", NOW)).toEqual({ ok: false, status: 415 });
    expect(await attachReceiptPhoto(db, store, id, jpeg, null, NOW)).toEqual({ ok: false, status: 415 });
    expect(await attachReceiptPhoto(db, store, id, new Uint8Array(), "image/jpeg", NOW)).toEqual({ ok: false, status: 413 });
    expect(await attachReceiptPhoto(db, store, id, new Uint8Array(MAX_RECEIPT_PHOTO_BYTES + 1), "image/webp", NOW)).toEqual({ ok: false, status: 413 });
    expect(await attachReceiptPhoto(db, store, "missing", jpeg, "image/jpeg", NOW)).toEqual({ ok: false, status: 404 });
    expect(await attachReceiptPhoto(db, store, id, jpeg, "image/jpeg", new Date(NOW.getTime() + 16 * 60_000))).toEqual({ ok: false, status: 409 });
    expect(await receiptPhotoFile(db, store, "missing")).toBeUndefined();
  });
});

describe("loadReceiptHistory", () => {
  it("is empty with no receipts", async () => {
    expect(await loadReceiptHistory(getDb(), NOW)).toEqual([]);
  });

  it("lists photo and email receipts by day, newest first", async () => {
    const db = getDb();
    const photo = await photoReceipt();
    const store = await db.repo("stores").create({ name: "עץ השדה", kind: "online", website: "", note: "", categories: [], isProjectDefault: false, senders: [], createdAt: "" });
    // The first sync brings old emails all at once: they go by when they were sent.
    const known = await mail({ storeId: store.id, sentAt: "2026-12-18T15:18:00Z", receivedAt: "2026-12-19T05:00:00Z" });
    const fromText = await mail({ status: "parsed", sentAt: "2026-12-18T10:00:00Z", receivedAt: "2026-12-19T05:00:00Z" });
    const unread = await mail({ status: "new", parsed: null, sentAt: "2026-12-10T09:00:00Z", receivedAt: "2026-12-19T05:00:00Z" });

    const days = await loadReceiptHistory(db, NOW);
    expect(days.map((d) => d.label)).toEqual(["היום", "אתמול", "יום חמישי, 10 בדצמבר"]);
    expect(days[0].rows).toEqual([{ href: photoReceiptHref(photo), time: "07:30", kind: "צילום", store: "שופרסל דיל", total: "₪87.40", summary: "2 חזרו למלאי · פריט אחד כבר היה במלאי · 3 לא במלאי", money: "נוספה כהוצאה" }]);
    expect(days[1].rows).toEqual([
      { href: receiptHref(`m-${known.id}`), time: "17:18", kind: "מייל", store: "עץ השדה", total: "₪120.50", summary: MAIL_STATUS.matched, money: "" },
      { href: receiptHref(`m-${fromText.id}`), time: "12:00", kind: "מייל", store: "ירקניה", total: "₪120.50", summary: MAIL_STATUS.parsed, money: "" },
    ]);
    expect(days[2].rows).toEqual([{ href: receiptHref(`m-${unread.id}`), time: "11:00", kind: "מייל", store: "קבלה מהמייל", total: "", summary: MAIL_STATUS.new, money: "" }]);
  });

  it("names a photo with no store 'קבלה' and shows at most the newest receipts", async () => {
    for (let i = 0; i < HISTORY_LIMIT + 1; i++) await photoReceipt({ store: i === HISTORY_LIMIT ? "" : "א" }, new Date(NOW.getTime() - (HISTORY_LIMIT - i) * 1000));
    const rows = (await loadReceiptHistory(getDb(), NOW)).flatMap((d) => d.rows);
    expect(rows).toHaveLength(HISTORY_LIMIT);
    expect(rows[0].store).toBe("קבלה");
  });
});

describe("loadReceiptDetail", () => {
  it("shows a photo receipt: what came back, what was already there, what is not in the pantry", async () => {
    const db = getDb();
    const id = await photoReceipt();
    await db.repo<PhotoReceipt>(COLLECTION).update(id, { photo: true });
    expect(await loadReceiptDetail(db, `p-${id}`, NOW)).toEqual({
      kind: "צילום",
      store: "שופרסל דיל",
      date: "18/12/2026",
      saved: "נשמרה היום 07:30",
      total: "₪87.40",
      photo: receiptPhotoUrl(id),
      expenseHref: "/expenses/e1",
      status: "נוספה כהוצאה",
      orphan: false,
      id,
      groups: [
        { title: "חזרו למלאי", lines: [{ name: "חלב תנובה 3% (חלב)", text: "0 יח׳ ← 2 יח׳" }, { name: "אורז", text: "נגמר ← יש" }] },
        { title: "כבר היו במלאי", lines: [{ name: "קמח", text: "5 יח׳" }, { name: "חלב", text: "0 יח׳" }] },
        { title: "לא במלאי", lines: [{ name: "במבה", text: "" }, { name: "עגבניות", text: "0.5 ק״ג" }, { name: "פיתות", text: "3" }] },
      ],
    });
  });

  it("a photo receipt with no store, lines, photo or expense", async () => {
    const id = await photoReceipt({ store: "", lines: [], expenseId: "" });
    expect(await loadReceiptDetail(getDb(), `p-${id}`, NOW)).toMatchObject({ store: "קבלה", photo: "", expenseHref: "", groups: [] });
  });

  it("shows an email receipt with what it bought and what happened to it", async () => {
    const db = getDb();
    const store = await db.repo("stores").create({ name: "עץ השדה", kind: "online", website: "", note: "", categories: [], isProjectDefault: false, senders: [], createdAt: "" });
    const known = await mail({ storeId: store.id });
    expect(await loadReceiptDetail(db, `m-${known.id}`, NOW)).toEqual({
      kind: "מייל",
      store: "עץ השדה",
      date: "17/12/2026",
      saved: "הגיעה אתמול 10:00",
      total: "₪120.50",
      photo: "",
      expenseHref: "",
      status: MAIL_STATUS.matched,
      orphan: false,
      id: "",
      groups: [{ title: "מה נקנה", lines: [{ name: "תפוחים", text: "1 ק״ג" }] }],
    });
    const plain = await mail();
    expect((await loadReceiptDetail(db, `m-${plain.id}`, NOW))?.store).toBe("ירקניה");
    const failed = await mail({ status: "failed", parsed: null });
    expect(await loadReceiptDetail(db, `m-${failed.id}`, NOW)).toMatchObject({ store: "קבלה מהמייל", date: "", total: "", status: MAIL_STATUS.failed, groups: [] });
  });

  it.each(["p-", "m-", "", "x-abc", "p-missing", "m-missing"])("%j is not found", async (key) => {
    expect(await loadReceiptDetail(getDb(), key, NOW)).toBeUndefined();
  });
});

// ---- Waiting for the bank charge ----

const bankTx = (id: string, over: Partial<BankTransaction> = {}) =>
  getDb()
    .repo<BankTransaction>("bank-transactions")
    .set(id, {
      date: "2026-12-18", businessName: "טיב טעם רשתות יגאל אלון", amount: 39462, categoryLabel: "", category: "מכולת", installment: "",
      accountNickname: "", status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "", ...over,
    });

const waitingReceipt = (over: Partial<Parameters<typeof recordPhotoReceipt>[1]> = {}, at = new Date("2026-12-18T15:18:00Z")) =>
  photoReceipt({ store: "טיב טעם", date: "2026-12-18", total: 52340, expenseId: "", lines: [], ...over }, at);

const tx0 = (over: Partial<BankTransaction> = {}): BankTransaction => ({
  id: "t", date: "2026-12-18", businessName: "טיב טעם", amount: 39462, categoryLabel: "", category: "מכולת", installment: "",
  accountNickname: "", status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "", ...over,
});

describe("fitsCharge / findPhotoTransaction", () => {
  it.each<[number, number, boolean]>([
    [52340, 39462, true],
    [52340, 52340, true],
    [52340, 52540, true],
    [52340, 52541, false],
    [52340, 26170, true],
    [52340, 26169, false],
  ])("receipt %d, charged %d -> %s", (total, charged, fits) => expect(fitsCharge(total, charged)).toBe(fits));

  it("same store, 3 days, not ignored or taken; closest date, then closest amount", () => {
    const p = { store: "טיב טעם", date: "2026-12-18", total: 52340 };
    const txs = [
      tx0({ id: "far", date: "2026-12-22" }),
      tx0({ id: "other", businessName: "שופרסל" }),
      tx0({ id: "ignored", status: "ignored" }),
      tx0({ id: "taken" }),
      tx0({ id: "near-low", date: "2026-12-19", amount: 30000 }),
      tx0({ id: "near-high", date: "2026-12-19", amount: 50000 }),
    ];
    expect(findPhotoTransaction(p, txs, new Set(["taken"]))?.id).toBe("near-high");
    expect(findPhotoTransaction(p, [...txs, tx0({ id: "same-day" })], new Set(["taken"]))?.id).toBe("same-day");
    expect(findPhotoTransaction(p, [tx0({ id: "a", amount: 40000 }), tx0({ id: "b", amount: 40000 })], new Set())?.id).toBe("a");
    expect(findPhotoTransaction(p, [], new Set())).toBeUndefined();
  });
});

describe("matchPhotoReceipts", () => {
  it("joins a waiting receipt photo to its charge, once, and writes it to the log", async () => {
    const db = getDb();
    const id = await waitingReceipt();
    await bankTx("t1");
    await bankTx("t2", { businessName: "שופרסל" });
    expect(await matchPhotoReceipts(db, NOW)).toBe(1);
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(id))?.txId).toBe("t1");
    const events = await db.repo<AuditEvent>(AUDIT).list();
    expect(events.map((e) => [e.entityId, e.label, e.source])).toEqual([["t1", "קבלה מצולמת צורפה לתנועה: טיב טעם רשתות יגאל אלון", "קבלה"]]);
    // Nothing is waiting any more.
    expect(await matchPhotoReceipts(db, NOW)).toBe(0);
  });

  it("skips charges another receipt has, receipts with an expense or 'לא צריך', and waits when nothing fits", async () => {
    const db = getDb();
    await bankTx("t1");
    await mail({ txId: "t1" });
    const waits = await waitingReceipt();
    await waitingReceipt({ expenseId: "e9" });
    const dismissed = await waitingReceipt();
    await db.repo<PhotoReceipt>(COLLECTION).update(dismissed, { dismissed: true });
    expect(await matchPhotoReceipts(db, NOW)).toBe(0);
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(waits))?.txId).toBe("");
    // Two receipts, one charge: the older receipt gets it.
    await bankTx("t2");
    const later = await waitingReceipt({}, new Date("2026-12-18T16:00:00Z"));
    expect(await matchPhotoReceipts(db, NOW)).toBe(1);
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(waits))?.txId).toBe("t2");
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(later))?.txId).toBe("");
  });

  it("reads receipts saved before this change (no txId) as waiting", async () => {
    const db = getDb();
    const { id } = await db.repo<Omit<PhotoReceipt, "txId">>(COLLECTION).create({ store: "טיב טעם", date: "2026-12-18", total: 52340, expenseId: "", lines: [], savedAt: "2026-12-18T15:18:00Z", photo: false });
    await bankTx("t1");
    expect(await matchPhotoReceipts(db, NOW)).toBe(1);
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(id))?.txId).toBe("t1");
  });

  it("with no waiting receipts reads nothing else", async () => {
    expect(await matchPhotoReceipts(getDb(), NOW)).toBe(0);
  });
});

describe("photoMoney", () => {
  const p = (over: Partial<PhotoReceipt> = {}): PhotoReceipt => ({
    id: "p", store: "טיב טעם", date: "2026-12-18", total: 52340, expenseId: "", lines: [], savedAt: "2026-12-18T15:18:00Z", photo: false, txId: "", dismissed: false, ...over,
  });
  it.each<[string, PhotoReceipt, BankTransaction | undefined, { text: string; expenseId: string; orphan: boolean }]>([
    ["approved, with a discount", p({ txId: "t" }), tx0({ status: "approved", expenseId: "e1" }), { text: "חויב בבנק ₪394.62 · הנחה ₪128.78", expenseId: "e1", orphan: false }],
    ["approved, same amount", p({ txId: "t" }), tx0({ status: "approved", expenseId: "e1", amount: 52340 }), { text: "חויב בבנק ₪523.40", expenseId: "e1", orphan: false }],
    ["in the inbox", p({ txId: "t" }), tx0(), { text: "מחכה לאישור בתיבת הבנק: ₪394.62 · הנחה ₪128.78", expenseId: "", orphan: false }],
    ["charge ignored", p({ txId: "t" }), tx0({ status: "ignored" }), { text: "החיוב מהבנק (₪394.62) לא נכנס להוצאות", expenseId: "", orphan: false }],
    ["expense added", p({ expenseId: "e2" }), undefined, { text: "נוספה כהוצאה", expenseId: "e2", orphan: false }],
    ["dismissed", p({ dismissed: true }), undefined, { text: "בלי הוצאה", expenseId: "", orphan: false }],
    ["waiting", p(), undefined, { text: "מחכה לחיוב מהבנק", expenseId: "", orphan: false }],
    ["joined charge gone", p({ txId: "t" }), undefined, { text: "מחכה לחיוב מהבנק", expenseId: "", orphan: false }],
    ["no charge after 7 days", p({ date: "2026-12-11" }), undefined, { text: "לא הגיע חיוב מהבנק", expenseId: "", orphan: true }],
  ])("%s", (_, receipt, tx, money) => expect(photoMoney(receipt, tx, NOW)).toEqual(money));
});

describe("receipts with no bank charge", () => {
  it("are asked about after 7 days; adding makes an expense of the receipt total", async () => {
    const db = getDb();
    const old = await waitingReceipt({ date: "2026-12-11", store: "" });
    const fresh = await waitingReceipt({ date: "2026-12-12" });
    expect(isOrphan((await db.repo<PhotoReceipt>(COLLECTION).get(fresh))!, NOW)).toBe(false);
    expect(await listOrphanReceipts(db, NOW)).toEqual([{ id: old, store: "קבלה", total: "₪523.40", date: "11/12/2026", href: photoReceiptHref(old) }]);
    expect(await addOrphanExpense(db, fresh, "a@b.c", NOW)).toBe(false);
    expect(await addOrphanExpense(db, old, "a@b.c", NOW)).toBe(true);
    const [expense] = await listMonthExpenses(db, "2026-12");
    expect(expense).toMatchObject({ amount: 52340, category: "מכולת", note: "קבלה", date: "2026-12-11", paidBy: "a@b.c", source: "receipt" });
    expect((await db.repo<PhotoReceipt>(COLLECTION).get(old))?.expenseId).toBe(expense.id);
    expect(await listOrphanReceipts(db, NOW)).toEqual([]);
    expect(await addOrphanExpense(db, old, "a@b.c", NOW)).toBe(false);
    expect(await addOrphanExpense(db, "missing", "a@b.c", NOW)).toBe(false);
  });

  it("'לא צריך' stops asking and adds nothing", async () => {
    const db = getDb();
    const old = await waitingReceipt({ date: "2026-12-01" });
    const named = await waitingReceipt({ date: "2026-12-02" });
    const sameDay = await waitingReceipt({ date: "2026-12-02" });
    expect((await listOrphanReceipts(db, NOW)).map((o) => o.id)).toEqual([old, ...[named, sameDay].sort()]);
    await dismissOrphan(db, sameDay, NOW);
    expect(await dismissOrphan(db, old, NOW)).toBe(true);
    expect(await dismissOrphan(db, old, NOW)).toBe(false);
    expect(await dismissOrphan(db, "missing", NOW)).toBe(false);
    expect((await listOrphanReceipts(db, NOW)).map((o) => o.id)).toEqual([named]);
    expect(await listMonthExpenses(db, "2026-12")).toHaveLength(0);
  });

  it("orphanText", () => {
    expect(orphanText(1)).toBe("קבלה אחת בלי חיוב מהבנק");
    expect(orphanText(3)).toBe("3 קבלות בלי חיוב מהבנק");
  });
});

describe("photoNotesByTransaction", () => {
  it("one line per transaction a receipt photo joined", async () => {
    const db = getDb();
    await bankTx("t1");
    await bankTx("t2", { amount: 52340 });
    await waitingReceipt({ txId: "t1" });
    await waitingReceipt({ txId: "t2" });
    await waitingReceipt({ txId: "gone" });
    await waitingReceipt();
    const notes = await photoNotesByTransaction(db);
    expect([...notes.entries()].sort()).toEqual([
      ["t1", "קבלה מצולמת ₪523.40 · הנחה ₪128.78"],
      ["t2", "קבלה מצולמת ₪523.40"],
    ]);
  });

  it("the receipts page and the receipt show what happened to the money", async () => {
    const db = getDb();
    await bankTx("t1", { status: "approved", expenseId: "e5" });
    const id = await waitingReceipt({ txId: "t1" });
    const row = (await loadReceiptHistory(db, NOW)).flatMap((d) => d.rows)[0];
    expect(row.money).toBe("חויב בבנק ₪394.62 · הנחה ₪128.78");
    expect(await loadReceiptDetail(db, `p-${id}`, NOW)).toMatchObject({ status: "חויב בבנק ₪394.62 · הנחה ₪128.78", expenseHref: "/expenses/e5", orphan: false, id });
  });
});
