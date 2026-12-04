import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";

export const COLLECTION = "sync-runs";
export const KEEP_DAYS = 14;
export const PRUNE_BATCH = 20;
export const PAGE_SIZE = 50;
/** Most runs read per page view (about 3 days of RiseUp runs). */
export const MAX_READ = 500;

export const SOURCES = ["riseup", "gmail"] as const;
export type Source = (typeof SOURCES)[number];
export type RunResult = "ok" | "expired" | "rate-limited" | "error" | "off";
export type Counts = { fetched?: number; added?: number; updated?: number; skipped?: number };

export type SyncRun = {
  id: string;
  source: Source;
  /** ISO times. */
  startedAt: string;
  finishedAt: string;
  result: RunResult;
  counts: Counts;
  /** Short fixed Hebrew text. Never error text, tokens or email/transaction content. */
  note: string;
  manual: boolean;
  /** Gmail only: short account name. */
  account: string;
};

export type RunInput = {
  source: Source;
  startedAt: Date;
  finishedAt: Date;
  result: RunResult;
  counts?: Counts;
  note?: string;
  manual?: boolean;
  account?: string;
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
      note: (input.note ?? "").slice(0, 100),
      manual: input.manual === true,
      account: cleanAccount(input.account),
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

export const SOURCE_NAMES: Record<Source, string> = { riseup: "ריסאפ", gmail: "מייל" };

export const RESULT_TEXT: Record<RunResult, string> = {
  ok: "תקין",
  expired: "הטוקן פג",
  "rate-limited": "נחסם זמנית",
  error: "שגיאה",
  off: "כבוי",
};

const timeFormat = new Intl.DateTimeFormat("he-IL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});
const hourKeyFormat = new Intl.DateTimeFormat("en-CA", {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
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

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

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

export type RunRow = {
  kind: "run";
  id: string;
  time: string;
  source: string;
  result: string;
  failed: boolean;
  counts: string;
  note: string;
  manual: boolean;
};
export type QuietRow = { kind: "quiet"; id: string; time: string; source: string; text: string };
export type ListRow = RunRow | QuietRow;

/** "ריצה אחת בלי שינוי", "6 ריצות בלי שינוי". */
export function quietText(n: number): string {
  return `${plural(n, "ריצה אחת", "ריצות")} בלי שינוי`;
}

function sourceText(run: SyncRun): string {
  const name = SOURCE_NAMES[run.source];
  return run.account ? `${name} · ${run.account}` : name;
}

/** Newest first. Quiet runs of one source inside one hour become one line. */
export function buildRows(runs: readonly SyncRun[]): ListRow[] {
  const rows: ListRow[] = [];
  const counts = new Map<string, number>();
  const groups = new Map<string, QuietRow>();
  for (const run of runs) {
    if (isQuiet(run)) {
      const hour = hourKeyFormat.format(new Date(run.finishedAt));
      const key = `${run.source}|${hour}`;
      const group = groups.get(key);
      const n = (counts.get(key) ?? 0) + 1;
      counts.set(key, n);
      if (group) {
        group.text = quietText(n);
        continue;
      }
      const row: QuietRow = {
        kind: "quiet",
        id: run.id,
        time: clockText(run.finishedAt),
        source: SOURCE_NAMES[run.source],
        text: quietText(1),
      };
      groups.set(key, row);
      rows.push(row);
      continue;
    }
    rows.push({
      kind: "run",
      id: run.id,
      time: clockText(run.finishedAt),
      source: sourceText(run),
      result: RESULT_TEXT[run.result],
      failed: run.result !== "ok" && run.result !== "off",
      counts: countsText(run.counts),
      note: run.note,
      manual: run.manual,
    });
  }
  return rows;
}

export type SourceCard = {
  source: Source;
  name: string;
  /** "היום 14:30", or "" when it never ran. */
  last: string;
  result: string;
  failed: boolean;
  /** "היום: 2 חדשות · 1 עודכנה" or "היום: אין חדש". */
  today: string;
  /** "היום 14:30", or "" when never. */
  lastOk: string;
};

export function buildCard(source: Source, runs: readonly SyncRun[], now: Date): SourceCard {
  const mine = runs.filter((r) => r.source === source);
  const last = mine[0];
  const today = todayIso(now);
  const added = { added: 0, updated: 0 };
  for (const r of mine) {
    if (todayIso(new Date(r.finishedAt)) !== today) continue;
    added.added += r.counts.added ?? 0;
    added.updated += r.counts.updated ?? 0;
  }
  const lastOk = mine.find((r) => r.result === "ok");
  return {
    source,
    name: SOURCE_NAMES[source],
    last: last ? runTimeText(last.finishedAt, now) : "",
    result: last ? RESULT_TEXT[last.result] : "עוד לא רץ",
    failed: !!last && last.result !== "ok" && last.result !== "off",
    today: `היום: ${countsText(added) || "אין חדש"}`,
    lastOk: lastOk ? runTimeText(lastOk.finishedAt, now) : "",
  };
}

export type SyncsView = {
  cards: SourceCard[];
  rows: ListRow[];
  filter: Source | "";
  page: number;
  hasNext: boolean;
};

/** Valid source from the query string, else "" (all). */
export function parseFilter(raw: string | undefined): Source | "" {
  return SOURCES.find((s) => s === raw) ?? "";
}

/** Page number from the query string, at least 1. */
export function parsePage(raw: string | undefined): number {
  const n = Number(raw);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** What /settings/syncs shows. Reads the newest MAX_READ runs only (no composite index needed). */
export async function loadSyncsView(
  db: Db,
  query: { source?: string; page?: string } = {},
  now: Date = new Date(),
): Promise<SyncsView> {
  const all = await db.repo<SyncRun>(COLLECTION).list({ orderBy: { field: "finishedAt", direction: "desc" }, limit: MAX_READ });
  const filter = parseFilter(query.source);
  const page = parsePage(query.page);
  const shown = filter ? all.filter((r) => r.source === filter) : all;
  const rows = buildRows(shown);
  const start = (page - 1) * PAGE_SIZE;
  return {
    cards: SOURCES.map((s) => buildCard(s, all, now)),
    rows: rows.slice(start, start + PAGE_SIZE),
    filter,
    page,
    hasNext: rows.length > start + PAGE_SIZE,
  };
}
