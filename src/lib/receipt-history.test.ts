import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { createMemoryPhotoStore } from "@/lib/photo-store";
import type { Receipt } from "@/lib/receipts";
import {
  attachReceiptPhoto,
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
      storeId: "",
      subject: "הזמנה",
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
    expect(days[0].rows).toEqual([{ href: photoReceiptHref(photo), time: "07:30", kind: "צילום", store: "שופרסל דיל", total: "₪87.40", summary: "2 חזרו למלאי · פריט אחד כבר היה במלאי · 3 לא במלאי" }]);
    expect(days[1].rows).toEqual([
      { href: receiptHref(`m-${known.id}`), time: "17:18", kind: "מייל", store: "עץ השדה", total: "₪120.50", summary: MAIL_STATUS.matched },
      { href: receiptHref(`m-${fromText.id}`), time: "12:00", kind: "מייל", store: "ירקניה", total: "₪120.50", summary: MAIL_STATUS.parsed },
    ]);
    expect(days[2].rows).toEqual([{ href: receiptHref(`m-${unread.id}`), time: "11:00", kind: "מייל", store: "קבלה מהמייל", total: "", summary: MAIL_STATUS.new }]);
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
      status: "",
      subject: "",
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
      saved: "נשלחה אתמול 10:00",
      total: "₪120.50",
      photo: "",
      expenseHref: "",
      status: MAIL_STATUS.matched,
      subject: "הזמנה",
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
