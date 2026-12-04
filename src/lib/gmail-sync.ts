import type { Db } from "@/lib/db";
import { geminiModel } from "@/lib/gemini";
import { COLLECTION, MAX_SEEN, listAccounts, type GmailAccount } from "@/lib/gmail-accounts";
import { decryptToken } from "@/lib/gmail-crypto";
import { gmailBase, refreshAccess, type FetchFn } from "@/lib/gmail-oauth";
import { ingestMail, MAX_BODY_CHARS } from "@/lib/mail-ingest";
import { processReceipts, type ReceiptModel } from "@/lib/receipts";
import { listStores } from "@/lib/stores";
import { logRun, type Counts, type RunResult } from "@/lib/sync-log";
import { loadFirstNames } from "@/lib/users";

type Env = Record<string, string | undefined>;

export const MAX_PER_RUN = 20;
export const LIST_SIZE = 50;
export const NEWER_THAN = "3d";

export type GmailHeader = { name: string; value: string };
export type GmailPart = { mimeType?: string; headers?: GmailHeader[]; body?: { data?: string }; parts?: GmailPart[] };
export type GmailMessage = { id: string; internalDate?: string; payload?: GmailPart };

/** Gmail search: store senders, last 3 days. "@shop.com" becomes "shop.com", which matches the domain. */
export function searchQuery(senders: readonly string[]): string {
  return `from:(${senders.map((s) => s.replace(/^@/, "")).join(" OR ")}) newer_than:${NEWER_THAN}`;
}

const decode = (data: string) => Buffer.from(data, "base64url").toString("utf8");

function find(part: GmailPart | undefined, mime: string): string | undefined {
  if (!part) return undefined;
  if (part.mimeType === mime && part.body?.data) return decode(part.body.data);
  for (const p of part.parts ?? []) {
    const found = find(p, mime);
    if (found !== undefined) return found;
  }
  return undefined;
}

/** Tags out, a few entities decoded, spaces squeezed. Plain text only: the result is never shown as HTML. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

/** Plain text part, else the HTML part as text, else "". */
export function messageBody(message: GmailMessage): string {
  const plain = find(message.payload, "text/plain");
  if (plain?.trim()) return plain.slice(0, MAX_BODY_CHARS);
  const html = find(message.payload, "text/html");
  return html ? htmlToText(html).slice(0, MAX_BODY_CHARS) : "";
}

const header = (message: GmailMessage, name: string) =>
  message.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";

/** A Gmail message in the shape `ingestMail` takes. */
export function toPayload(message: GmailMessage, account: string): Record<string, string> {
  const internal = Number(message.internalDate);
  const date = header(message, "date");
  return {
    gmailId: message.id,
    messageId: header(message, "message-id"),
    account,
    from: header(message, "from"),
    subject: header(message, "subject"),
    date: Number.isFinite(internal) && internal > 0 ? new Date(internal).toISOString() : date,
    body: messageBody(message),
  };
}

async function getJson(url: string, token: string, fetchFn: FetchFn): Promise<Record<string, unknown> | undefined> {
  try {
    const res = await fetchFn(url, { headers: { authorization: `Bearer ${token}` } });
    return res.ok ? ((await res.json()) as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

/** Ids from users.messages.list. undefined when the call failed. */
export async function listIds(token: string, query: string, env: Env, fetchFn: FetchFn): Promise<string[] | undefined> {
  const url = `${gmailBase(env)}/gmail/v1/users/me/messages?${new URLSearchParams({ q: query, maxResults: String(LIST_SIZE) })}`;
  const body = await getJson(url, token, fetchFn);
  if (!body) return undefined;
  const messages = Array.isArray(body.messages) ? (body.messages as { id?: unknown }[]) : [];
  return messages.flatMap((m) => (typeof m.id === "string" ? [m.id] : []));
}

export async function getMessage(token: string, id: string, env: Env, fetchFn: FetchFn): Promise<GmailMessage | undefined> {
  const url = `${gmailBase(env)}/gmail/v1/users/me/messages/${encodeURIComponent(id)}?format=full`;
  const body = await getJson(url, token, fetchFn);
  return body ? ({ ...body, id } as GmailMessage) : undefined;
}

export type AccountRun = { result: RunResult; counts: Counts; note: string };

/** One account: fetch what we have not seen (max 20), save it as receipts. Counts only. */
export async function syncAccount(
  db: Db,
  account: GmailAccount,
  name: string,
  senders: readonly string[],
  env: Env,
  fetchFn: FetchFn,
  now: Date,
): Promise<AccountRun> {
  const repo = db.repo<GmailAccount>(COLLECTION);
  if (account.status === "reauth") return { result: "expired", counts: {}, note: "צריך לחבר מחדש" };
  const refresh = decryptToken(account.token, env);
  if (!refresh) {
    await repo.update(account.id, { status: "reauth" });
    return { result: "expired", counts: {}, note: "צריך לחבר מחדש" };
  }
  const access = await refreshAccess(refresh, env, fetchFn);
  if (!access.ok) {
    if (access.reason === "invalid_grant") {
      await repo.update(account.id, { status: "reauth" });
      return { result: "expired", counts: {}, note: "צריך לחבר מחדש" };
    }
    return { result: "error", counts: {}, note: "החיבור לגוגל נכשל" };
  }
  if (senders.length === 0) return { result: "ok", counts: { fetched: 0, added: 0, skipped: 0 }, note: "" };

  const ids = await listIds(access.accessToken, searchQuery(senders), env, fetchFn);
  if (!ids) return { result: "error", counts: {}, note: "קריאת המיילים נכשלה" };
  const seen = new Set(account.seen);
  const fresh = ids.filter((id) => !seen.has(id)).slice(0, MAX_PER_RUN);
  const counts: Counts = { fetched: 0, added: 0, skipped: 0 };
  let failed = false;
  for (const id of fresh) {
    const message = await getMessage(access.accessToken, id, env, fetchFn);
    if (!message) {
      failed = true;
      continue;
    }
    counts.fetched!++;
    const result = await ingestMail(db, toPayload(message, name), now);
    if (result === "saved") counts.added!++;
    else counts.skipped!++;
    seen.add(id);
  }
  await repo.update(account.id, { seen: [...seen].slice(-MAX_SEEN) });
  return failed ? { result: "error", counts, note: "חלק מהמיילים לא נקראו" } : { result: "ok", counts, note: "" };
}

export type GmailSummary = { accounts: number; ok: boolean; fetched: number; added: number };

/** Every connected account, then parse and match receipts once. Each account logs one run. Never throws. */
export async function runGmail(
  db: Db,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
  now: Date = new Date(),
  manual = false,
  model: ReceiptModel | undefined = geminiModel(env, fetchFn),
): Promise<GmailSummary> {
  const summary: GmailSummary = { accounts: 0, ok: true, fetched: 0, added: 0 };
  try {
    const accounts = await listAccounts(db);
    const names = await loadFirstNames(db, accounts.map((a) => a.id));
    const senders = [...new Set((await listStores(db)).flatMap((s) => s.senders))].sort();
    for (const account of accounts) {
      const startedAt = new Date();
      let run: AccountRun;
      try {
        run = await syncAccount(db, account, names[account.id], senders, env, fetchFn, now);
      } catch {
        run = { result: "error", counts: {}, note: "הסנכרון נכשל" };
      }
      summary.accounts++;
      summary.fetched += run.counts.fetched ?? 0;
      summary.added += run.counts.added ?? 0;
      if (run.result !== "ok") summary.ok = false;
      // A connection that is already known to be dead is not logged again every run.
      if (account.status !== "reauth") {
        await logRun(db, { source: "gmail", startedAt, finishedAt: new Date(), ...run, manual, account: names[account.id] });
      }
    }
    if (accounts.length > 0) await processReceipts(db, model);
  } catch {
    summary.ok = false;
  }
  return summary;
}
