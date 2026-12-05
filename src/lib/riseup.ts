import type { Db } from "@/lib/db";
import { shiftDay } from "@/lib/dates";
import { shiftMonth } from "@/lib/expense-month";
import { isCategory, MAX_AMOUNT_AGOROT, todayIso, type Category, type Expense } from "@/lib/expenses";
import type { RunItem } from "@/lib/sync-log";

export const DEFAULT_RISEUP_BASE = "https://input.riseup.co.il";
export const MAX_TEXT_LENGTH = 100;

export type TransactionStatus = "pending" | "approved" | "ignored";

/** A bank / card transaction waiting for a decision. Text fields are plain, untrusted text. */
export type BankTransaction = {
  id: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  businessName: string;
  /** Integer agorot. */
  amount: number;
  /** RiseUp's own category name. */
  categoryLabel: string;
  /** Our guess. */
  category: Category;
  /** "2/6", or "" when not an installment. */
  installment: string;
  accountNickname: string;
  status: TransactionStatus;
  /** Looks like an expense somebody already wrote by hand. */
  likelyDuplicate: boolean;
  /** Set when approved. */
  expenseId: string;
  syncedAt: string;
};

export type RiseupStatus = "ok" | "expired";
/** `lastSyncAt` is the last try (even a failed one). `lastOkAt` is the last try that worked, "" if never. */
export type RiseupState = { status: RiseupStatus; lastSyncAt: string; lastOkAt: string };

export const RISEUP_STATE_DOC = "riseup";

type Env = Record<string, string | undefined>;
export type FetchFn = (url: string, init: { headers: Record<string, string> }) => Promise<Response>;

/** The feature is on only when a token is set. */
export function riseupConfigured(env: Env = process.env): boolean {
  // Terraform puts "unset" in the secret until the owner adds the real token.
  const token = env.RISEUP_PAT?.trim();
  return !!token && token !== "unset";
}

/** Keep letters and digits-like text only: no control or invisible characters, trimmed, shortened. */
export function cleanText(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_TEXT_LENGTH);
}

const CATEGORY_WORDS: [Category, string[]][] = [
  ["מכולת", ["מכולת", "סופר", "מזון", "מצרכים", "שוק"]],
  ["אוכל בחוץ", ["מסעד", "בית קפה", "בתי קפה", "קפה", "אוכל בחוץ", "משלוח", "פאב", "בר "]],
  ["חשבונות", ["חשבונות", "חשמל", "מים", "גז", "ארנונה", "תקשורת", "אינטרנט", "סלולר", "טלפון", "ביטוח", "שכירות", "ועד בית"]],
  ["רכב", ["רכב", "דלק", "תחבורה", "חניה", "כבישי אגרה", "מוסך", "תחבורה ציבורית"]],
  ["בריאות", ["בריאות", "רפואה", "תרופות", "רופא", "קופת חולים", "שיניים", "פארם"]],
  ["בילויים", ["בילוי", "בידור", "פנאי", "תרבות", "קולנוע", "מנויים", "ספורט", "נופש", "חופשה"]],
  ["בית", ["בית", "ריהוט", "דיור", "תחזוקה", "כלי בית", "גן", "שיפוצים"]],
];

/** Map RiseUp's category name to one of ours. Falls back to "אחר". */
export function guessCategory(label: string): Category {
  const text = label.trim();
  if (isCategory(text)) return text;
  for (const [category, words] of CATEGORY_WORDS) {
    if (words.some((w) => text.includes(w))) return category;
  }
  return "אחר";
}

/** "2/6" for installment 2 of 6, else "". */
export function installmentText(raw: Record<string, unknown>): string {
  if (raw.isInstallment !== true) return "";
  const n = raw.installmentNumber;
  const total = raw.totalNumberOfInstallments ?? raw.totalNumberOfPayments;
  if (typeof n !== "number" || typeof total !== "number" || !(n > 0) || !(total > 0)) return "";
  return `${Math.floor(n)}/${Math.floor(total)}`;
}

export type ParsedTransaction = Omit<BankTransaction, "status" | "likelyDuplicate" | "expenseId" | "syncedAt">;

/** One RiseUp transaction -> ours. Undefined for income, excluded, or anything unusable. */
export function parseTransaction(raw: unknown): ParsedTransaction | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  if (r.isIncome === true || r.isExcluded === true) return undefined;
  const id = typeof r.transactionId === "string" ? r.transactionId.trim() : "";
  if (!id || id.includes("/")) return undefined;
  if (typeof r.amount !== "number" || !Number.isFinite(r.amount)) return undefined;
  const amount = Math.round(Math.abs(r.amount) * 100);
  if (amount <= 0 || amount > MAX_AMOUNT_AGOROT) return undefined;
  const when = new Date(typeof r.transactionDate === "string" ? r.transactionDate : "");
  if (Number.isNaN(when.getTime())) return undefined;
  const categoryLabel = cleanText(r.categoryLabel);
  return {
    id,
    date: todayIso(when),
    businessName: cleanText(r.businessName),
    amount,
    categoryLabel,
    category: guessCategory(categoryLabel),
    installment: installmentText(r),
    accountNickname: cleanText(r.accountNickname),
  };
}

/** Same amount and a date within 2 days of a manual expense that no approval created. */
export function isLikelyDuplicate(tx: { amount: number; date: string }, expenses: Expense[]): boolean {
  const from = shiftDay(tx.date, -2);
  const to = shiftDay(tx.date, 2);
  return expenses.some((e) => e.amount === tx.amount && e.date >= from && e.date <= to);
}

export type SyncResult =
  | { ok: true; fetched: number; added: number; updated: number; items: RunItem[] }
  | { ok: false; reason: "expired" | "rate-limited" | "error" };

export type SyncOptions = {
  /** Current cashflow month, YYYY-MM. The one before it is fetched too. */
  month: string;
  token: string;
  fetchFn?: FetchFn;
  apiBase?: string;
  now?: Date;
};

async function saveState(db: Db, status: RiseupStatus, lastSyncAt: string): Promise<void> {
  const before = await loadRiseupState(db);
  const lastOkAt = status === "ok" ? lastSyncAt : (before?.lastOkAt ?? "");
  await db.repo<RiseupState & { id: string }>("settings").set(RISEUP_STATE_DOC, { status, lastSyncAt, lastOkAt });
}

/** Current status for the settings page. */
export async function loadRiseupState(db: Db): Promise<RiseupState | undefined> {
  const doc = await db.repo<RiseupState & { id: string }>("settings").get(RISEUP_STATE_DOC);
  if (!doc) return undefined;
  const status = doc.status === "expired" ? "expired" : "ok";
  const lastSyncAt = String(doc.lastSyncAt ?? "");
  // Older docs have no lastOkAt: an "ok" state's last try was a good one.
  const lastOkAt = doc.lastOkAt === undefined ? (status === "ok" ? lastSyncAt : "") : String(doc.lastOkAt);
  return { status, lastSyncAt, lastOkAt };
}

type Fetched = { ok: true; items: unknown[] } | { ok: false; reason: "expired" | "rate-limited" | "error" };

async function fetchMonth(fetchFn: FetchFn, base: string, token: string, month: string): Promise<Fetched> {
  let res: Response;
  try {
    res = await fetchFn(`${base}/api/external/transactions?cashflowMonth=${month}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    });
  } catch (err) {
    // Never print the error object: it could carry the request headers.
    console.error("riseup: request failed", err instanceof Error ? err.name : "unknown");
    return { ok: false, reason: "error" };
  }
  if (res.status === 401) return { ok: false, reason: "expired" };
  if (res.status === 429) {
    console.error("riseup: rate limited (429), stopping");
    return { ok: false, reason: "rate-limited" };
  }
  if (!res.ok) {
    console.error("riseup: unexpected status", res.status);
    return { ok: false, reason: "error" };
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    console.error("riseup: response is not JSON");
    return { ok: false, reason: "error" };
  }
  const items = (body as { transactions?: unknown } | null)?.transactions;
  if (!Array.isArray(items)) {
    console.error("riseup: response has no transactions list");
    return { ok: false, reason: "error" };
  }
  return { ok: true, items };
}

/** True when nothing but the sync time would change. */
export function sameFields(stored: object, next: Record<string, unknown>): boolean {
  const s = stored as Record<string, unknown>;
  return Object.keys(next).every((k) => k === "syncedAt" || JSON.stringify(s[k]) === JSON.stringify(next[k]));
}

/**
 * Pull this and the previous cashflow month into `bank-transactions`.
 * New ones are "pending". A transaction that already has a status keeps it.
 */
export async function syncRiseup(db: Db, options: SyncOptions): Promise<SyncResult> {
  const { month, token, fetchFn = fetch as FetchFn, apiBase = DEFAULT_RISEUP_BASE, now = new Date() } = options;
  const stamp = now.toISOString();
  const parsed = new Map<string, ParsedTransaction>();
  let fetched = 0;
  for (const m of [shiftMonth(month, -1), month]) {
    const page = await fetchMonth(fetchFn, apiBase, token, m);
    if (!page.ok) {
      if (page.reason === "expired") await saveState(db, "expired", stamp);
      return page;
    }
    fetched += page.items.length;
    for (const item of page.items) {
      const tx = parseTransaction(item);
      if (tx) parsed.set(tx.id, tx);
    }
  }

  const txs = [...parsed.values()];
  const repo = db.repo<BankTransaction>("bank-transactions");
  let added = 0;
  let updated = 0;
  const items: RunItem[] = [];
  if (txs.length > 0) {
    const dates = txs.map((t) => t.date).sort();
    const from = shiftDay(dates[0], -2);
    const to = shiftDay(dates[dates.length - 1], 2);
    const range = [
      { field: "date", op: ">=" as const, value: from },
      { field: "date", op: "<=" as const, value: to },
    ];
    // One read for the whole range: the sync runs every 10 minutes, so no read or write per transaction.
    const stored = await repo.list({ where: range });
    const byId = new Map(stored.map((t) => [t.id, t]));
    const fromApprovals = new Set(stored.filter((t) => t.status === "approved").map((t) => t.expenseId));
    const manual = (await db.repo<Expense>("expenses").list({ where: range })).filter((e) => !fromApprovals.has(e.id));
    for (const tx of txs) {
      const existing = byId.get(tx.id);
      if (existing && existing.status !== "pending") continue;
      const { id, ...fields } = tx;
      const data = { ...fields, likelyDuplicate: isLikelyDuplicate(tx, manual), syncedAt: stamp };
      if (existing && sameFields(existing, data)) continue;
      if (existing) {
        await repo.update(id, data);
        updated++;
      } else {
        await repo.set(id, { ...data, status: "pending", expenseId: "" });
        added++;
      }
      items.push({
        kind: "bank",
        id,
        business: tx.businessName,
        amount: tx.amount,
        date: tx.date,
        category: tx.category,
        duplicate: data.likelyDuplicate,
        change: existing ? "updated" : "new",
      });
    }
  }
  await saveState(db, "ok", stamp);
  return { ok: true, fetched, added, updated, items };
}
