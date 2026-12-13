import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import type { Receipt } from "@/lib/receipts";
import type { BankTransaction } from "@/lib/riseup";
import type { Store } from "@/lib/stores";

export const COLLECTION = "sync-runs";
export const KEEP_DAYS = 14;
export const PRUNE_BATCH = 20;
/** Most runs read per page view (about 3 days of RiseUp runs). */
export const MAX_READ = 500;

export const SOURCES = ["riseup", "gmail"] as const;
export type Source = (typeof SOURCES)[number];
export type RunResult = "ok" | "expired" | "rate-limited" | "error" | "off";
export type Counts = { fetched?: number; added?: number; updated?: number; skipped?: number };

/** Most refs kept per run. */
export const MAX_ITEMS = 50;

/**
 * A small ref to what a run touched: ids and short display fields only.
 * Never email text, tokens or anything else from the source.
 */
export type RunItem =
  | {
      kind: "bank";
      /** Bank transaction id. */
      id: string;
      business: string;
      /** Agorot. */
      amount: number;
      /** YYYY-MM-DD */
      date: string;
      category: string;
      duplicate: boolean;
      change: "new" | "updated";
    }
  | {
      kind: "mail";
      /** Receipt id. */
      id: string;
      subject: string;
      /** ISO time of the email. */
      date: string;
    };

export type SyncRun = {
  id: string;
  source: Source;
  /** ISO times. */
  startedAt: string;
  finishedAt: string;
  result: RunResult;
  counts: Counts;
  /** What the run added or updated (max 50). Old runs have none. */
  items?: RunItem[];
  /** Short fixed Hebrew text. Never error text, tokens or email/transaction content. */
  note: string;
  manual: boolean;
  /** Whose account the run is for: the app user's first name. Old runs have "". */
  account: string;
  /** Email of the person it is for. Shown name is looked up at read time. Old runs have none. */
  owner?: string;
};

export type RunInput = {
  source: Source;
  startedAt: Date;
  finishedAt: Date;
  result: RunResult;
  counts?: Counts;
  items?: readonly RunItem[];
  note?: string;
  manual?: boolean;
  account?: string;
  owner?: string;
};

/** Note of a backfill run. Such runs are always shown, never folded into "no change". */
export const BACKFILL_NOTE = "השלמה";

const DAY_MS = 86_400_000;

function smallNumber(n: unknown): number | undefined {
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : undefined;
}

/** Keep only the four known counts, as small whole numbers. */
export function cleanCounts(counts: Counts = {}): Counts {
  const out: Counts = {};
  for (const key of ["fetched", "added", "updated", "skipped"] as const) {
    const n = smallNumber(counts[key]);
    if (n !== undefined) out[key] = n;
  }
  return out;
}

const str = (v: string, max: number) => v.slice(0, max);

/** At most MAX_ITEMS refs, every field shortened. */
export function cleanItems(items: readonly RunItem[] = []): RunItem[] {
  return items.slice(0, MAX_ITEMS).map((i): RunItem => {
    if (i.kind === "bank") {
      return {
        kind: "bank",
        id: str(i.id, 100),
        business: str(i.business, 100),
        amount: smallNumber(i.amount) ?? 0,
        date: str(i.date, 10),
        category: str(i.category, 20),
        duplicate: i.duplicate === true,
        change: i.change === "updated" ? "updated" : "new",
      };
    }
    return { kind: "mail", id: str(i.id, 100), subject: str(i.subject, 100), date: str(i.date, 30) };
  });
}

/** A short account name, never an email address. */
export function cleanAccount(account: string | undefined): string {
  const a = (account ?? "").trim().slice(0, 20);
  return a.includes("@") ? "" : a;
}

/**
 * Record one run and drop at most PRUNE_BATCH runs older than KEEP_DAYS.
 * Never throws: a broken log must not break a sync.
 */
export async function logRun(db: Db, input: RunInput): Promise<void> {
  try {
    const repo = db.repo<SyncRun>(COLLECTION);
    await repo.create({
      source: input.source,
      startedAt: input.startedAt.toISOString(),
      finishedAt: input.finishedAt.toISOString(),
      result: input.result,
      counts: cleanCounts(input.counts),
      items: cleanItems(input.items),
      note: (input.note ?? "").slice(0, 100),
      manual: input.manual === true,
      account: cleanAccount(input.account),
      owner: (input.owner ?? "").slice(0, 100),
    });
    const cutoff = new Date(input.finishedAt.getTime() - KEEP_DAYS * DAY_MS).toISOString();
    const old = await repo.list({
      where: [{ field: "finishedAt", op: "<", value: cutoff }],
      orderBy: { field: "finishedAt" },
      limit: PRUNE_BATCH,
    });
    for (const run of old) await repo.delete(run.id);
  } catch (err) {
    console.error("sync-log: could not write", err instanceof Error ? err.name : "unknown");
  }
}

export const SOURCE_NAMES: Record<Source, string> = { riseup: "רייזאפ", gmail: "מייל" };

const timeFormat = new Intl.DateTimeFormat("he-IL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "14:30", 24h, Asia/Jerusalem. */
export function clockText(iso: string): string {
  return timeFormat.format(new Date(iso));
}

/** "היום 14:30", "אתמול 09:05" or "03/12/2026 14:30". */
export function runTimeText(iso: string, now: Date): string {
  return `${dateText(todayIso(new Date(iso)), todayIso(now))} ${clockText(iso)}`;
}

/** "2 חדשות · 1 עודכנה". Empty when nothing came in. */
export function countsText(counts: Counts): string {
  const parts: string[] = [];
  if (counts.added) parts.push(counts.added === 1 ? "חדשה אחת" : `${counts.added} חדשות`);
  if (counts.updated) parts.push(`${counts.updated} עודכנה`);
  return parts.join(" · ");
}

/** A run with nothing new: ok, and nothing added or updated. */
export function isQuiet(run: Pick<SyncRun, "result" | "counts" | "note">): boolean {
  return run.result === "ok" && !run.counts.added && !run.counts.updated && !run.note.startsWith(BACKFILL_NOTE);
}

/** One line in an opened run. */
export type Detail = {
  key: string;
  title: string;
  /** "₪77.77 · 10/02/2026 · מכולת" */
  meta: string;
  /** Short facts: "חדשה", "כנראה כבר נרשם", "עוד לא הותאם". */
  notes: string[];
  /** Where to see it, or "". */
  href: string;
  linkText: string;
};

/** Shown for runs without an account (old runs). */
export const NO_ACCOUNT = "—";

/** "עדו", or "—" when the run has no account. */
export function accountLabel(account: string | undefined): string {
  return account || NO_ACCOUNT;
}

/** "מייל · דפנה", "רייזאפ · —". */
export function sourceText(source: Source, account: string | undefined): string {
  return `${SOURCE_NAMES[source]} · ${accountLabel(account)}`;
}

const NO_NAME = "ללא שם";

export const PENDING_LINK = "לאישור מהבנק";

/** Where a bank transaction can be seen: its expense once approved, else its row in the inbox. */
function txLink(tx: BankTransaction | undefined): { href: string; linkText: string } {
  if (!tx || tx.status === "ignored") return { href: "", linkText: "" };
  if (tx.status === "approved" && tx.expenseId) return { href: `/expenses/${tx.expenseId}`, linkText: "להוצאה" };
  return { href: `/expenses/inbox#tx-${encodeURIComponent(tx.id)}`, linkText: PENDING_LINK };
}

export function bankDetail(item: Extract<RunItem, { kind: "bank" }>, tx: BankTransaction | undefined, today: string): Detail {
  const state = tx?.status === "approved" ? "אושרה" : tx?.status === "ignored" ? "נדחתה" : item.change === "new" ? "חדשה" : "עודכנה";
  const notes = [state];
  if (item.duplicate) notes.push("כנראה כבר נרשם");
  return {
    key: item.id,
    title: item.business || NO_NAME,
    meta: [formatShekel(item.amount), dateText(item.date, today), item.category].join(" · "),
    notes,
    ...txLink(tx),
  };
}

export function mailDetail(
  item: Extract<RunItem, { kind: "mail" }>,
  receipt: Receipt | undefined,
  tx: BankTransaction | undefined,
  stores: readonly Pick<Store, "id" | "name">[],
  today: string,
): Detail {
  const store = stores.find((s) => s.id === receipt?.storeId)?.name ?? "";
  const notes: string[] = [];
  const parsed = receipt?.parsed;
  if (receipt?.status === "failed") notes.push("לא הצלחנו לקרוא את ההזמנה");
  else if (!parsed) notes.push("עוד לא נקרא");
  else {
    const n = parsed.items.length;
    notes.push(`סה״כ ${formatShekel(parsed.total)} · ${n === 1 ? "פריט אחד" : `${n} פריטים`}`);
    if (receipt?.status === "duplicate") notes.push("אותה הזמנה כבר נקראה");
    else if (tx) notes.push(`הותאם: ${tx.businessName || NO_NAME} ${formatShekel(tx.amount)}`);
    else notes.push("עוד לא הותאם");
  }
  return {
    key: item.id,
    title: [store, item.subject].filter(Boolean).join(" · ") || "מייל",
    meta: dateText(todayIso(new Date(item.date)), today),
    notes,
    ...txLink(tx),
  };
}

/** Details of the given runs, by run id. Looks up only the refs the runs hold. */
export async function loadDetails(db: Db, runs: readonly SyncRun[], now: Date): Promise<Map<string, Detail[]>> {
  const today = todayIso(now);
  const txRepo = db.repo<BankTransaction>("bank-transactions");
  const receiptRepo = db.repo<Receipt>("receipts");
  const stores = await db.repo<Store>("stores").list();
  const out = new Map<string, Detail[]>();
  for (const run of runs) {
    const details: Detail[] = [];
    for (const item of run.items ?? []) {
      if (item.kind === "bank") {
        details.push(bankDetail(item, await txRepo.get(item.id), today));
        continue;
      }
      const receipt = await receiptRepo.get(item.id);
      const tx = receipt?.txId ? await txRepo.get(receipt.txId) : undefined;
      details.push(mailDetail(item, receipt, tx, stores, today));
    }
    out.set(run.id, details);
  }
  return out;
}
