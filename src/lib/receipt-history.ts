import { RECEIPT_SOURCE, recordEvent } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { addExpense, todayIso, type Expense } from "@/lib/expenses";
import type { PhotoStore } from "@/lib/photo-store";
import { daysApart, listReceipts, MATCH_AGOROT, MATCH_DAYS, ORPHAN_DAYS, sameStore, type Receipt, type ReceiptStatus } from "@/lib/receipts";
import type { BankTransaction } from "@/lib/riseup";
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
  /** The expense made from it: by hand ("להוסיף הוצאה") or, for receipts saved before 2026-12-19, right away. "" when none. */
  expenseId: string;
  /** The bank transaction it waits for and joined (same store, 3 days, the bank amount wins). "" until one comes. */
  txId?: string;
  /** "לא צריך": no bank charge came and no expense is wanted. */
  dismissed?: boolean;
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
  const saved = await repoOf(db).create({ txId: "", dismissed: false, ...input, savedAt: now.toISOString(), photo: false });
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

// ---- Waiting for the bank charge (Edo, 2026-12-19) ----

const TX = "bank-transactions";
/** The bank can charge less than the receipt (a discount, club cashback), not less than half. */
export function fitsCharge(total: number, charged: number): boolean {
  return charged <= total + MATCH_AGOROT && charged * 2 >= total;
}

/** The bank transaction for a receipt photo: same store, within 3 days, an amount that fits, not ignored or taken. Closest date, then amount. */
export function findPhotoTransaction(p: Pick<PhotoReceipt, "store" | "date" | "total">, txs: readonly BankTransaction[], taken: ReadonlySet<string>): BankTransaction | undefined {
  const fits = txs.filter(
    (t) => t.status !== "ignored" && !taken.has(t.id) && sameStore({ name: p.store }, t.businessName) && fitsCharge(p.total, t.amount) && daysApart(t.date, p.date) <= MATCH_DAYS,
  );
  const rank = (t: BankTransaction) => [daysApart(t.date, p.date), Math.abs(p.total - t.amount)];
  return fits.sort((a, b) => rank(a)[0] - rank(b)[0] || rank(a)[1] - rank(b)[1] || a.id.localeCompare(b.id))[0];
}

const waiting = (p: PhotoReceipt) => !p.txId && !p.expenseId && !p.dismissed;

/** Join every waiting receipt photo to its bank transaction, when one has come. Returns how many were joined. */
export async function matchPhotoReceipts(db: Db, now: Date = new Date()): Promise<number> {
  const photos = (await repoOf(db).list()).filter(waiting).sort((a, b) => a.savedAt.localeCompare(b.savedAt));
  if (photos.length === 0) return 0;
  const [txs, mails, all] = await Promise.all([db.repo<BankTransaction>(TX).list(), listReceipts(db), repoOf(db).list()]);
  const taken = new Set([...mails.map((r) => r.txId), ...all.map((p) => p.txId ?? "")].filter((id) => id !== ""));
  let joined = 0;
  for (const p of photos) {
    const tx = findPhotoTransaction(p, txs, taken);
    if (!tx) continue;
    taken.add(tx.id);
    await repoOf(db).update(p.id, { txId: tx.id });
    joined++;
    await recordEvent(db, { section: "expenses", action: "edit", entityId: tx.id, label: `קבלה מצולמת צורפה לתנועה: ${tx.businessName}`, actor: RECEIPT_SOURCE, source: RECEIPT_SOURCE }, now);
  }
  return joined;
}

/** No charge came within 7 days of the purchase, nothing was added and nobody said "לא צריך". */
export function isOrphan(p: PhotoReceipt, now: Date): boolean {
  return waiting(p) && daysApart(p.date, todayIso(now)) > ORPHAN_DAYS;
}

export type OrphanRow = { id: string; store: string; total: string; date: string; href: string };

/** Receipt photos the app asks about: "להוסיף הוצאה?". Oldest first. */
export async function listOrphanReceipts(db: Db, now: Date = new Date()): Promise<OrphanRow[]> {
  return (await repoOf(db).list())
    .filter((p) => isOrphan(p, now))
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
    .map((p) => ({ id: p.id, store: p.store || "קבלה", total: formatShekel(p.total), date: formatDate(p.date), href: photoReceiptHref(p.id) }));
}

/** "קבלה אחת בלי חיוב מהבנק" */
export function orphanText(count: number): string {
  return count === 1 ? "קבלה אחת בלי חיוב מהבנק" : `${count} קבלות בלי חיוב מהבנק`;
}

/** "להוסיף הוצאה" on a receipt photo that no bank charge came for. False when it is not such a receipt (any more). */
export async function addOrphanExpense(db: Db, id: string, email: string, now: Date = new Date()): Promise<boolean> {
  const p = await repoOf(db).get(id);
  if (!p || !isOrphan(p, now)) return false;
  // The receipt was checked when it was saved, so the expense is valid.
  const added = (await addExpense(db, email, { amount: (p.total / 100).toFixed(2), category: "מכולת", note: p.store || "קבלה", date: p.date }, now, "receipt")) as { ok: true; expense: Expense };
  await repoOf(db).update(id, { expenseId: added.expense.id });
  return true;
}

/** "לא צריך": the receipt stays, without an expense, and the app stops asking. */
export async function dismissOrphan(db: Db, id: string, now: Date = new Date()): Promise<boolean> {
  const p = await repoOf(db).get(id);
  if (!p || !isOrphan(p, now)) return false;
  await repoOf(db).update(id, { dismissed: true });
  return true;
}

/** For the bank inbox: the receipt photo joined to each transaction, as one line ("קבלה מצולמת ₪523.40 · הנחה ₪128.78"). */
export async function photoNotesByTransaction(db: Db): Promise<Map<string, string>> {
  const [photos, txs] = await Promise.all([repoOf(db).list(), db.repo<BankTransaction>(TX).list()]);
  const byId = new Map(txs.map((t) => [t.id, t]));
  const out = new Map<string, string>();
  for (const p of photos) {
    const tx = p.txId ? byId.get(p.txId) : undefined;
    if (tx) out.set(tx.id, `קבלה מצולמת ${formatShekel(p.total)}${discountText(p.total, tx.amount)}`);
  }
  return out;
}

const discountText = (total: number, charged: number) => (total > charged ? ` · הנחה ${formatShekel(total - charged)}` : "");

/** What happened to the money of a receipt photo, in one line, and the expense when there is one. */
export function photoMoney(p: PhotoReceipt, tx: BankTransaction | undefined, now: Date): { text: string; expenseId: string; orphan: boolean } {
  if (p.txId && tx) {
    const charged = `${formatShekel(tx.amount)}${discountText(p.total, tx.amount)}`;
    if (tx.status === "approved") return { text: `חויב בבנק ${charged}`, expenseId: tx.expenseId, orphan: false };
    if (tx.status === "ignored") return { text: `החיוב מהבנק (${formatShekel(tx.amount)}) לא נכנס להוצאות`, expenseId: "", orphan: false };
    return { text: `מחכה לאישור בתיבת הבנק: ${charged}`, expenseId: "", orphan: false };
  }
  if (p.expenseId) return { text: "נוספה כהוצאה", expenseId: p.expenseId, orphan: false };
  if (p.dismissed) return { text: "בלי הוצאה", expenseId: "", orphan: false };
  if (isOrphan(p, now)) return { text: "לא הגיע חיוב מהבנק", expenseId: "", orphan: true };
  return { text: "מחכה לחיוב מהבנק", expenseId: "", orphan: false };
}

// ---- What the pages show ----

export type Kind = "צילום" | "מייל";

export type HistoryRow = { href: string; time: string; kind: Kind; store: string; total: string; summary: string; money: string };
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
  const [photos, mails, stores, txs] = await Promise.all([repoOf(db).list(), listReceipts(db), listStores(db), db.repo<BankTransaction>(TX).list()]);
  const txOf = (p: PhotoReceipt) => txs.find((t) => t.id === p.txId);
  const storeName = (r: Receipt) => stores.find((s) => s.id === r.storeId)?.name || r.parsed?.store || "קבלה מהמייל";
  const entries: Entry[] = [
    ...photos.map((p) => ({
      at: p.savedAt,
      row: { href: photoReceiptHref(p.id), time: clockText(p.savedAt), kind: "צילום" as const, store: p.store || "קבלה", total: formatShekel(p.total), summary: photoSummary(p.lines), money: photoMoney(p, txOf(p), now).text },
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
        money: "",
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
  /** For emails: what happened to it. For photos: what happened to the money. */
  status: string;
  /** A photo with no bank charge after 7 days: the page asks "להוסיף הוצאה?". */
  orphan: boolean;
  /** The photo receipt's id, for the buttons. "" for emails. */
  id: string;
  groups: DetailGroup[];
};

const quantityText = (l: { quantity: number; unit: string }) => (l.quantity === 1 && !l.unit ? "" : `${formatQuantity(l.quantity)}${l.unit ? ` ${l.unit}` : ""}`);

function savedText(iso: string, now: Date): string {
  const day = dayHeading(todayIso(new Date(iso)), todayIso(now));
  return `${day} ${clockText(iso)}`;
}

function photoDetail(p: PhotoReceipt, tx: BankTransaction | undefined, now: Date): ReceiptDetail {
  const money = photoMoney(p, tx, now);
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
    expenseHref: money.expenseId ? `/expenses/${encodeURIComponent(money.expenseId)}` : "",
    status: money.text,
    orphan: money.orphan,
    id: p.id,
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
    saved: `הגיעה ${savedText(m.sentAt, now)}`,
    total: m.parsed ? formatShekel(m.parsed.total) : "",
    photo: "",
    expenseHref: "",
    status: MAIL_STATUS[m.status],
    orphan: false,
    id: "",
    groups: items.length === 0 ? [] : [{ title: "מה נקנה", lines: items.map((i) => ({ name: i.name, text: quantityText(i) })) }],
  };
}

/** One receipt by its page key ("p-<id>" for a photo, "m-<id>" for an email). undefined when not found. */
export async function loadReceiptDetail(db: Db, key: string, now: Date = new Date()): Promise<ReceiptDetail | undefined> {
  const id = key.slice(2);
  if (!id) return undefined;
  if (key.startsWith("p-")) {
    const p = await repoOf(db).get(id);
    if (!p) return undefined;
    const tx = p.txId ? await db.repo<BankTransaction>(TX).get(p.txId) : undefined;
    return photoDetail(p, tx, now);
  }
  if (key.startsWith("m-")) {
    const m = await db.repo<Receipt>("receipts").get(id);
    return m && mailDetail(db, m, now);
  }
  return undefined;
}
