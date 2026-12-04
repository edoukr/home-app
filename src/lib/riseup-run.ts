import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { monthOf } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import { logRun } from "@/lib/sync-log";
import { loadRiseupState, riseupConfigured, syncRiseup, type FetchFn, type SyncResult } from "@/lib/riseup";

type Env = Record<string, string | undefined>;

/** Sync with the token and server from the environment. "off" when no token is set. */
export async function runSync(
  db: Db,
  env: Env = process.env,
  fetchFn?: FetchFn,
  now: Date = new Date(),
  manual = false,
): Promise<SyncResult | { ok: false; reason: "off" }> {
  const result = await runSyncOnce(db, env, fetchFn, now);
  await logRun(db, {
    source: "riseup",
    startedAt: now,
    finishedAt: new Date(),
    result: result.ok ? "ok" : result.reason,
    counts: result.ok ? { fetched: result.fetched, added: result.added, updated: result.updated } : {},
    manual,
  });
  return result;
}

async function runSyncOnce(
  db: Db,
  env: Env,
  fetchFn: FetchFn | undefined,
  now: Date,
): Promise<SyncResult | { ok: false; reason: "off" }> {
  if (!riseupConfigured(env)) return { ok: false, reason: "off" };
  return syncRiseup(db, {
    month: monthOf(todayIso(now)),
    token: env.RISEUP_PAT!.trim(),
    apiBase: env.RISEUP_API_BASE?.trim() || undefined,
    fetchFn,
    now,
  });
}

/** Counts only, never transaction text. */
export function syncResponse(result: Awaited<ReturnType<typeof runSync>>): { status: number; body: Record<string, unknown> } {
  if (result.ok) return { status: 200, body: { ok: true, fetched: result.fetched, added: result.added, updated: result.updated } };
  const status = { off: 404, expired: 502, "rate-limited": 429, error: 502 }[result.reason];
  return { status, body: { ok: false, reason: result.reason } };
}

/** Text for the settings page and the sync button. */
export function syncMessage(result: Awaited<ReturnType<typeof runSync>>): string {
  if (result.ok) return result.added > 0 ? `נוספו ${result.added} תנועות חדשות` : "אין תנועות חדשות";
  if (result.reason === "expired") return "צריך לחדש טוקן בריסאפ";
  if (result.reason === "rate-limited") return "יותר מדי בקשות, נסו שוב עוד כמה דקות";
  if (result.reason === "off") return "החיבור לריסאפ לא מוגדר";
  return "הסנכרון נכשל, נסו שוב מאוחר יותר";
}

const timeFormat = new Intl.DateTimeFormat("he-IL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "היום · 06:00", "אתמול · 21:30" or "03/12/2026 · 06:00". */
export function syncTimeText(iso: string, now: Date): string {
  return `${dateText(todayIso(new Date(iso)), todayIso(now))} · ${timeFormat.format(new Date(iso))}`;
}

export type RiseupView =
  | { configured: false }
  | { configured: true; expired: boolean; statusText: string; lastSync: string };

/** What the settings page shows. */
export async function loadRiseupView(db: Db, env: Env = process.env, now: Date = new Date()): Promise<RiseupView> {
  if (!riseupConfigured(env)) return { configured: false };
  const state = await loadRiseupState(db);
  const expired = state?.status === "expired";
  return {
    configured: true,
    expired,
    statusText: expired ? "צריך לחדש טוקן בריסאפ" : state ? "הטוקן תקין" : "עוד לא סונכרן",
    lastSync: state?.lastSyncAt ? syncTimeText(state.lastSyncAt, now) : "",
  };
}
