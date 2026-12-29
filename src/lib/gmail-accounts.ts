import { logGmail } from "@/lib/audit-settings";
import type { Db } from "@/lib/db";
import { decryptToken, encryptToken } from "@/lib/gmail-crypto";
import { listStores, watchedStores } from "@/lib/stores";
import { exchangeCode, gmailAddress, oauthConfigured, revokeToken, type FetchFn } from "@/lib/gmail-oauth";

type Env = Record<string, string | undefined>;

export const COLLECTION = "gmail-accounts";
/** Seen Gmail ids kept per account. */
export const MAX_SEEN = 300;

export type GmailAccount = {
  id: string;
  /** Refresh token, AES-256-GCM. Never plain text. */
  token: string;
  /** The Gmail address that was connected. */
  gmail: string;
  status: "ok" | "reauth";
  /** Gmail ids already handled. */
  seen: string[];
  connectedAt: string;
  /** When the one-time 60-day backfill finished. null or missing: not done yet (old accounts have none). */
  backfilledAt?: string | null;
  /** Gmail pageToken of the next backfill page. "" or missing: start from the first page. */
  backfillCursor?: string;
  /** Mails read by the backfill so far. */
  backfillCount?: number;
};

const repoOf = (db: Db) => db.repo<GmailAccount>(COLLECTION);

export const listAccounts = (db: Db) => repoOf(db).list();

export async function saveAccount(db: Db, email: string, refreshToken: string, gmail: string, env: Env = process.env, now: Date = new Date()): Promise<void> {
  await repoOf(db).set(email.toLowerCase(), {
    token: encryptToken(refreshToken, env),
    gmail,
    status: "ok",
    seen: [],
    connectedAt: now.toISOString(),
    backfilledAt: null,
    backfillCursor: "",
    backfillCount: 0,
  });
}

export type ConnectResult = "connected" | "failed";

/** Finish the OAuth flow: code -> tokens -> address -> encrypted doc. */
export async function connectAccount(
  db: Db,
  email: string,
  code: string,
  origin: string,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
  now: Date = new Date(),
): Promise<ConnectResult> {
  const tokens = await exchangeCode(code, origin, env, fetchFn);
  if (!tokens) return "failed";
  const gmail = await gmailAddress(tokens.accessToken, env, fetchFn);
  if (!gmail) return "failed";
  await saveAccount(db, email, tokens.refreshToken, gmail, env, now);
  await logGmail(db, email, true, now);
  return "connected";
}

/** Revoke at Google (best effort), then delete the doc. */
export async function disconnectAccount(db: Db, email: string, env: Env = process.env, fetchFn: FetchFn = fetch, now: Date = new Date()): Promise<void> {
  const account = await repoOf(db).get(email.toLowerCase());
  if (!account) return;
  const token = decryptToken(account.token, env);
  if (token) await revokeToken(token, env, fetchFn);
  await repoOf(db).delete(account.id);
  await logGmail(db, email, false, now);
}

export type GmailView = { state: "connected" | "reauth" | "none"; text: string; gmail: string; backfill: string };

/** What /settings/gmail shows for one user. */
export async function loadGmailView(db: Db, email: string): Promise<GmailView> {
  const account = await repoOf(db).get(email.toLowerCase());
  if (!account) return { state: "none", text: "לא מחובר", gmail: "", backfill: "" };
  if (account.status === "reauth") return { state: "reauth", text: "צריך לחבר מחדש", gmail: account.gmail, backfill: "" };
  const backfill = account.backfilledAt ? "" : `מייבא הזמנות של 60 הימים האחרונים… (${account.backfillCount ?? 0} עד עכשיו)`;
  return { state: "connected", text: `מחובר: ${account.gmail}`, gmail: account.gmail, backfill };
}

export const RECONNECT_LINE = { text: "המייל שלך התנתק", linkText: "חיבור מחדש", href: "/api/gmail/connect" };

/** The quiet line on the user's own home, only when their own Gmail needs them. undefined otherwise. */
export async function loadReconnectLine(db: Db, email: string | null | undefined, env: Env = process.env) {
  if (!email || !oauthConfigured(env)) return undefined;
  const account = await repoOf(db).get(email.toLowerCase());
  return account?.status === "reauth" ? RECONNECT_LINE : undefined;
}

/** Start connecting, and come back to `from` (a path on this app) afterwards. */
export const connectHrefFrom = (from: string): string => `/api/gmail/connect?from=${encodeURIComponent(from)}`;

export const CONNECT_MESSAGES: Record<string, string> = {
  failed: "החיבור נכשל, נסו שוב",
  denied: "החיבור בוטל",
};

/**
 * The note after coming back from Google or after disconnecting. Connected and disconnected have no text:
 * the status line already says it, so only the URL is cleaned. undefined for an unknown key.
 */
export const connectNote = (key: string | undefined): { text?: string } | undefined =>
  key && ["connected", "disconnected", ...Object.keys(CONNECT_MESSAGES)].includes(key) ? { text: CONNECT_MESSAGES[key] } : undefined;

export const CONNECT_LINE = { text: "חיבור המייל שלך, לקבלות מהחנויות", href: "/api/gmail/connect?from=%2F", dismissText: "לא עכשיו" };

const PROMPTS = "gmail-prompts";
type Prompt = { id: string; dismissedAt: string };

/**
 * The quiet "connect your Gmail" line on the person's own home.
 * Only when they have no connection, did not dismiss it, and some store has sender emails to read.
 */
export async function loadConnectLine(db: Db, email: string | null | undefined, env: Env = process.env) {
  if (!email || !oauthConfigured(env)) return undefined;
  const id = email.toLowerCase();
  if (await repoOf(db).get(id)) return undefined;
  if (await db.repo<Prompt>(PROMPTS).get(id)) return undefined;
  return watchedStores(await listStores(db)).length > 0 ? CONNECT_LINE : undefined;
}

/** "לא עכשיו": hide the connect line for this person for good. */
export async function dismissConnectLine(db: Db, email: string, now: Date = new Date()): Promise<void> {
  await db.repo<Prompt>(PROMPTS).set(email.toLowerCase(), { dismissedAt: now.toISOString() });
}

/** One-time notes on home after coming back from Google. */
export const HOME_MESSAGES: Record<string, string> = {
  connected: "המייל חובר",
  failed: CONNECT_MESSAGES.failed,
  denied: CONNECT_MESSAGES.denied,
};
