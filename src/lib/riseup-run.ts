import { parseAllowlist } from "@/lib/allowlist";
import { logRiseupAccount } from "@/lib/audit-settings";
import { loadPeople, type Payer } from "@/lib/users";
import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { inboxHref } from "@/lib/nav";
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
  const account = await loadRiseupAccount(db, env);
  await logRun(db, {
    source: "riseup",
    account: account.name,
    owner: account.owner,
    startedAt: now,
    finishedAt: new Date(),
    result: result.ok ? "ok" : result.reason,
    counts: result.ok ? { fetched: result.fetched, added: result.added, updated: result.updated } : {},
    items: result.ok ? result.items : [],
    manual,
  });
  return result;
}

export const ACCOUNT_DOC = "riseup-account";
export const ACCOUNT_ERROR = "בוחרים אחד מהאנשים";

type AccountDoc = { id: string; owner?: unknown; name?: unknown };

/**
 * Whose RiseUp token this is, as an email of a known person.
 * Saved owner first. An old free-text name maps to the person who has that name, else to the admin
 * (first of ADMIN_EMAILS). With nobody to match, the first person.
 */
export function resolveOwner(doc: AccountDoc | undefined, people: readonly Payer[], adminEmails: string | undefined): string {
  const saved = people.find((p) => p.email === doc?.owner);
  if (saved) return saved.email;
  const legacy = typeof doc?.name === "string" ? doc.name.trim().toLowerCase() : "";
  const byName = legacy ? people.find((p) => p.name.toLowerCase() === legacy) : undefined;
  if (byName) return byName.email;
  for (const admin of parseAllowlist(adminEmails)) {
    const person = people.find((p) => p.email.toLowerCase() === admin);
    if (person) return person.email;
  }
  return people[0]?.email ?? "";
}

/** The owner of the RiseUp token: email and shown name ("" when there are no people yet). */
export async function loadRiseupAccount(db: Db, env: Env = process.env): Promise<{ owner: string; name: string }> {
  const people = await loadPeople(db);
  const owner = resolveOwner(await db.repo<AccountDoc>("settings").get(ACCOUNT_DOC), people, env.ADMIN_EMAILS);
  return { owner, name: people.find((p) => p.email === owner)?.name ?? "" };
}

export type AccountResult = { ok: true; owner: string } | { ok: false; error: string };

/** Save who owns the RiseUp token. Must be one of the people. */
export async function saveRiseupOwner(db: Db, owner: string, actor = "", now: Date = new Date(), env: Env = process.env): Promise<AccountResult> {
  const people = await loadPeople(db);
  const person = people.find((p) => p.email === owner);
  if (!person) return { ok: false, error: ACCOUNT_ERROR };
  const before = (await loadRiseupAccount(db, env)).name;
  await db.repo<{ id: string; owner: string }>("settings").set(ACCOUNT_DOC, { owner: person.email });
  await logRiseupAccount(db, actor, before, person.name, now);
  return { ok: true, owner: person.email };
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
  if (result.reason === "expired") return "הסנכרון לא עבד";
  if (result.reason === "rate-limited") return "יותר מדי בקשות, נסו שוב עוד כמה דקות";
  if (result.reason === "off") return "החיבור לרייזאפ לא מוגדר";
  return "הסנכרון נכשל, נסו שוב מאוחר יותר";
}

/** What the sync button shows: the text, and a link to the approvals when something was added. */
export function syncOutcome(result: Awaited<ReturnType<typeof runSync>>, from: string): { text: string; href: string } {
  const text = syncMessage(result);
  if (!result.ok || result.added === 0) return { text, href: "" };
  const count = result.added === 1 ? "נוספה תנועה אחת" : `נוספו ${result.added} תנועות`;
  return { text: `${count} — לאישור`, href: inboxHref(from) };
}

const timeFormat =new Intl.DateTimeFormat("he-IL", {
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
  | { configured: true; expired: boolean; statusText: string; lastOk: string; owner: string; people: Payer[] };

/** What the settings page shows. A failed try is never shown as an update. */
export async function loadRiseupView(db: Db, env: Env = process.env, now: Date = new Date()): Promise<RiseupView> {
  if (!riseupConfigured(env)) return { configured: false };
  const state = await loadRiseupState(db);
  const expired = state?.status === "expired";
  const okTime = state?.lastOkAt ? syncTimeText(state.lastOkAt, now) : "";
  const tryTime = state?.lastSyncAt ? syncTimeText(state.lastSyncAt, now) : "";
  const expiredText = tryTime ? `הטוקן פג · ניסיון אחרון ${tryTime}` : "הטוקן פג";
  return {
    configured: true,
    expired,
    statusText: expired ? expiredText : state ? "הטוקן תקין" : "עוד לא סונכרן",
    lastOk: okTime ? (expired ? `עדכון אחרון שהצליח: ${okTime}` : `עודכן ${okTime}`) : "",
    owner: (await loadRiseupAccount(db, env)).owner,
    people: await loadPeople(db),
  };
}
