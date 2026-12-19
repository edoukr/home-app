import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import type { PhotoStore } from "@/lib/photo-store";
import { listReceipts, type Receipt, type ReceiptStatus } from "@/lib/receipts";
import { listStores } from "@/lib/stores";
import { dayHeading } from "@/lib/sync-history";
import { clockText } from "@/lib/sync-log";
import { formatQuantity } from "@/lib/units";

/** Saved receipt photos. Kept apart from `receipts` (emails), so the email matching never sees them. */
export const COLLECTION = "photo-receipts";
/** The phone shrinks the photo to about 1600px JPEG; this is the hard cap. */
export const MAX_RECEIPT_PHOTO_BYTES = 4 * 1024 * 1024;
/** The photo is sent right after "שמירה"; later than this it is refused. */
export const PHOTO_WINDOW_MS = 15 * 60 * 1000;
/** How many receipts the history page shows (newest first). */
export const HISTORY_LIMIT = 100;

/**
 * What one receipt line did to the pantry.
 * restocked: back in stock (from -> to). full: matched, but the pantry already had enough.
 * repeat: an earlier line of the same receipt already matched that item. unknown: not in the pantry.
 */
export type LineOutcome = "restocked" | "full" | "repeat" | "unknown";

export type PhotoReceiptLine = {
  /** As read from the receipt (after the person's fixes). */
  name: string;
  quantity: number;
  unit: string;
  /** Agorot, or null. */
  price: number | null;
  outcome: LineOutcome;
  /** The pantry item it matched, "" when unknown. */
  itemId: string;
  itemName: string;
  /** Amount or state before and after, as text ("0 יח׳" -> "2 יח׳", "נגמר" -> "יש"). "" when unknown. */
  from: string;
  to: string;
};

export type PhotoReceipt = {
  id: string;
  store: string;
  /** YYYY-MM-DD, the purchase date on the receipt. */
  date: string;
  /** Agorot. */
  total: number;
  /** The expense it created. */
  expenseId: string;
  lines: PhotoReceiptLine[];
  /** ISO time it was saved. */
  savedAt: string;
  /** True once the photo itself is stored. */
  photo: boolean;
};

export type PhotoReceiptInput = Omit<PhotoReceipt, "id" | "savedAt" | "photo">;

const repoOf = (db: Db) => db.repo<PhotoReceipt>(COLLECTION);

/** Write the record of one saved receipt photo. Returns its id. */
export async function recordPhotoReceipt(db: Db, input: PhotoReceiptInput, now: Date = new Date()): Promise<string> {
  const saved = await repoOf(db).create({ ...input, savedAt: now.toISOString(), photo: false });
  return saved.id;
}

export const photoKey = (id: string) => `receipts/${id}.jpg`;
export const receiptPhotoUrl = (id: string) => `/api/receipts/${encodeURIComponent(id)}/photo`;

const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type AttachResult = { ok: true } | { ok: false; status: number };

/** Store the photo of a receipt saved in the last 15 minutes that has none yet. */
export async function attachReceiptPhoto(
  db: Db,
  store: PhotoStore,
  id: string,
  bytes: Uint8Array,
  contentType: string | null,
  now: Date = new Date(),
): Promise<AttachResult> {
  const type = (contentType ?? "").split(";")[0].trim().toLowerCase();
  if (!PHOTO_TYPES.includes(type)) return { ok: false, status: 415 };
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_RECEIPT_PHOTO_BYTES) return { ok: false, status: 413 };
  const receipt = await repoOf(db).get(id);
  if (!receipt) return { ok: false, status: 404 };
  if (receipt.photo || now.getTime() - Date.parse(receipt.savedAt) > PHOTO_WINDOW_MS) return { ok: false, status: 409 };
  await store.put(photoKey(id), bytes, type);
  await repoOf(db).update(id, { photo: true });
  return { ok: true };
}

/** The photo bytes of a receipt, undefined when it has none. */
export async function receiptPhotoFile(db: Db, store: PhotoStore, id: string): Promise<{ bytes: Uint8Array; contentType: string } | undefined> {
  const receipt = await repoOf(db).get(id);
  if (!receipt?.photo) return undefined;
  return store.get(photoKey(id));
}

// ---- What the pages show ----

export type Kind = "צילום" | "מייל";

export type HistoryRow = { href: string; time: string; kind: Kind; store: string; total: string; summary: string };
export type HistoryDay = { key: string; label: string; rows: HistoryRow[] };

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** "2 חזרו למלאי · 3 לא במלאי", or what was done when nothing came back. */
export function photoSummary(lines: readonly PhotoReceiptLine[]): string {
  const back = lines.filter((l) => l.outcome === "restocked").length;
  const full = lines.filter((l) => l.outcome === "full").length;
  const unknown = lines.filter((l) => l.outcome === "unknown").length;
  const parts = [
    back > 0 ? plural(back, "פריט אחד חזר למלאי", "חזרו למלאי") : "",
    full > 0 ? plural(full, "פריט אחד כבר היה במלאי", "כבר היו במלאי") : "",
    unknown > 0 ? plural(unknown, "פריט אחד לא במלאי", "לא במלאי") : "",
  ].filter(Boolean);
  return parts.length === 0 ? "בלי פריטים, רק הוצאה" : parts.join(" · ");
}

export const MAIL_STATUS: Record<ReceiptStatus, string> = {
  new: "עוד לא נקראה",
  parsed: "נקראה, מחכה לתנועה מהבנק",
  matched: "צורפה לתנועה מהבנק",
  restocked: "חזרה למלאי",
  duplicate: "כפולה, לא נספרה",
  failed: "לא הצלחתי לקרוא אותה",
};

const mailKey = (id: string) => `m-${id}`;
const photoHrefKey = (id: string) => `p-${id}`;
export const receiptHref = (key: string) => `/inventory/receipts/${encodeURIComponent(key)}`;
export const photoReceiptHref = (id: string) => receiptHref(photoHrefKey(id));

type Entry = { at: string; row: HistoryRow };

/** Photo and email receipts, newest first, grouped by day ("היום", "אתמול", "יום שני, 15 בדצמבר"). */
export async function loadReceiptHistory(db: Db, now: Date = new Date()): Promise<HistoryDay[]> {
  const [photos, mails, stores] = await Promise.all([repoOf(db).list(), listReceipts(db), listStores(db)]);
  const storeName = (r: Receipt) => stores.find((s) => s.id === r.storeId)?.name || r.parsed?.store || "קבלה מהמייל";
  const entries: Entry[] = [
    ...photos.map((p) => ({
      at: p.savedAt,
      row: { href: photoReceiptHref(p.id), time: clockText(p.savedAt), kind: "צילום" as const, store: p.store || "קבלה", total: formatShekel(p.total), summary: photoSummary(p.lines) },
    })),
    // An email goes by when it was sent: the first sync brings old emails all at once.
    ...mails.map((m) => ({
      at: m.sentAt,
      row: {
        href: receiptHref(mailKey(m.id)),
        time: clockText(m.sentAt),
        kind: "מייל" as const,
        store: storeName(m),
        total: m.parsed ? formatShekel(m.parsed.total) : "",
        summary: MAIL_STATUS[m.status],
      },
    })),
  ];
  entries.sort((a, b) => b.at.localeCompare(a.at));
  const today = todayIso(now);
  const days: HistoryDay[] = [];
  for (const e of entries.slice(0, HISTORY_LIMIT)) {
    const key = todayIso(new Date(e.at));
    let day = days[days.length - 1];
    if (day?.key !== key) {
      day = { key, label: dayHeading(key, today), rows: [] };
      days.push(day);
    }
    day.rows.push(e.row);
  }
  return days;
}

export type DetailLine = { name: string; text: string };
export type DetailGroup = { title: string; lines: DetailLine[] };

export type ReceiptDetail = {
  kind: Kind;
  store: string;
  /** "09/03/2026" */
  date: string;
  /** "נשמרה היום 17:18" */
  saved: string;
  total: string;
  /** The receipt photo, "" when not stored. */
  photo: string;
  /** The expense it created, "" when none. */
  expenseHref: string;
  /** For emails: what happened to it. */
  status: string;
  /** For emails: the subject line. */
  subject: string;
  groups: DetailGroup[];
};

const quantityText = (l: { quantity: number; unit: string }) => (l.quantity === 1 && !l.unit ? "" : `${formatQuantity(l.quantity)}${l.unit ? ` ${l.unit}` : ""}`);

function savedText(iso: string, now: Date): string {
  const day = dayHeading(todayIso(new Date(iso)), todayIso(now));
  return `${day} ${clockText(iso)}`;
}

function photoDetail(p: PhotoReceipt, now: Date): ReceiptDetail {
  const named = (l: PhotoReceiptLine) => (l.itemName && l.itemName !== l.name ? `${l.name} (${l.itemName})` : l.name);
  const groups: DetailGroup[] = [
    { title: "חזרו למלאי", lines: p.lines.filter((l) => l.outcome === "restocked").map((l) => ({ name: named(l), text: `${l.from} ← ${l.to}` })) },
    { title: "כבר היו במלאי", lines: p.lines.filter((l) => l.outcome === "full" || l.outcome === "repeat").map((l) => ({ name: named(l), text: l.to })) },
    { title: "לא במלאי", lines: p.lines.filter((l) => l.outcome === "unknown").map((l) => ({ name: l.name, text: quantityText(l) })) },
  ].filter((g) => g.lines.length > 0);
  return {
    kind: "צילום",
    store: p.store || "קבלה",
    date: formatDate(p.date),
    saved: `נשמרה ${savedText(p.savedAt, now)}`,
    total: formatShekel(p.total),
    photo: p.photo ? receiptPhotoUrl(p.id) : "",
    expenseHref: p.expenseId ? `/expenses/${encodeURIComponent(p.expenseId)}` : "",
    status: "",
    subject: "",
    groups,
  };
}

async function mailDetail(db: Db, m: Receipt, now: Date): Promise<ReceiptDetail> {
  const stores = await listStores(db);
  const items = m.parsed?.items ?? [];
  return {
    kind: "מייל",
    store: stores.find((s) => s.id === m.storeId)?.name || m.parsed?.store || "קבלה מהמייל",
    date: m.parsed ? formatDate(m.parsed.date) : "",
    saved: `נשלחה ${savedText(m.sentAt, now)}`,
    total: m.parsed ? formatShekel(m.parsed.total) : "",
    photo: "",
    expenseHref: "",
    status: MAIL_STATUS[m.status],
    subject: m.subject,
    groups: items.length === 0 ? [] : [{ title: "מה נקנה", lines: items.map((i) => ({ name: i.name, text: quantityText(i) })) }],
  };
}

/** One receipt by its page key ("p-<id>" for a photo, "m-<id>" for an email). undefined when not found. */
export async function loadReceiptDetail(db: Db, key: string, now: Date = new Date()): Promise<ReceiptDetail | undefined> {
  const id = key.slice(2);
  if (!id) return undefined;
  if (key.startsWith("p-")) {
    const p = await repoOf(db).get(id);
    return p && photoDetail(p, now);
  }
  if (key.startsWith("m-")) {
    const m = await db.repo<Receipt>("receipts").get(id);
    return m && mailDetail(db, m, now);
  }
  return undefined;
}
