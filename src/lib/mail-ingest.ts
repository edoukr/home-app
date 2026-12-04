import { createHash, timingSafeEqual } from "node:crypto";
import type { Db } from "@/lib/db";
import { logRun } from "@/lib/sync-log";
import { COLLECTION, type Receipt } from "@/lib/receipts";
import { listStores, storeForSender } from "@/lib/stores";

export const MAX_BODY_CHARS = 50_000;
export const MAX_FIELD_CHARS = 300;
export const KEY_HEADER = "x-ingest-key";

type Env = Record<string, string | undefined>;

const digest = (s: string) => createHash("sha256").update(s).digest();

/** Constant-time check of the X-Ingest-Key header. Off when the key is missing or still the "unset" placeholder. */
export function keyMatches(header: string | null | undefined, env: Env = process.env): boolean {
  const key = env.MAIL_INGEST_KEY?.trim();
  if (!key || key === "unset" || !header) return false;
  return timingSafeEqual(digest(header.trim()), digest(key));
}

export type MailPayload = {
  messageId: string;
  gmailId: string;
  account: string;
  from: string;
  subject: string;
  /** ISO time. */
  date: string;
  body: string;
};

const text = (v: unknown, max: number) => (typeof v === "string" ? v.slice(0, max) : undefined);

/** Strict check of what the script sent. undefined when it is not a usable email. */
export function parsePayload(raw: unknown): MailPayload | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const from = text(r.from, MAX_FIELD_CHARS);
  const gmailId = text(r.gmailId, MAX_FIELD_CHARS);
  const body = text(r.body, MAX_BODY_CHARS);
  const when = typeof r.date === "string" ? new Date(r.date) : undefined;
  if (!from || !gmailId || body === undefined || !when || Number.isNaN(when.getTime())) return undefined;
  return {
    messageId: normalizeMessageId(text(r.messageId, MAX_FIELD_CHARS) ?? ""),
    gmailId,
    account: text(r.account, MAX_FIELD_CHARS) ?? "",
    from,
    subject: text(r.subject, MAX_FIELD_CHARS) ?? "",
    date: when.toISOString(),
    body,
  };
}

/** "<ABC@mail.x>" -> "abc@mail.x" */
export function normalizeMessageId(raw: string): string {
  return raw.trim().replace(/^<|>$/g, "").trim().toLowerCase();
}

/** The same email in both mailboxes has the same Message-ID. Without one, fall back to the Gmail id. */
export function receiptId(p: Pick<MailPayload, "messageId" | "gmailId" | "account">): string {
  const key = p.messageId ? `m:${p.messageId}` : `g:${p.account}:${p.gmailId}`;
  return createHash("sha256").update(key).digest("hex").slice(0, 32);
}

export type IngestResult = "saved" | "duplicate" | "ignored" | "invalid";

/** Save one email as a `new` receipt. Senders that are not on a store are dropped. */
export async function ingestMail(db: Db, raw: unknown, now: Date = new Date()): Promise<IngestResult> {
  const mail = parsePayload(raw);
  if (!mail) return "invalid";
  const store = storeForSender(mail.from, await listStores(db));
  if (!store) return "ignored";
  const repo = db.repo<Receipt>(COLLECTION);
  const id = receiptId(mail);
  if (await repo.get(id)) return "duplicate";
  const receipt: Omit<Receipt, "id"> = {
    messageId: mail.messageId,
    gmailId: mail.gmailId,
    account: mail.account,
    from: mail.from,
    storeId: store.id,
    subject: mail.subject,
    text: mail.body,
    sentAt: mail.date,
    status: "new",
    parsed: null,
    txId: "",
    receivedAt: now.toISOString(),
  };
  await repo.set(id, receipt);
  return "saved";
}

/** All sender addresses and domains of all stores, for the script's search. */
export async function allSenders(db: Db): Promise<string[]> {
  return [...new Set((await listStores(db)).flatMap((s) => s.senders))].sort();
}

/** One sync-log run per ingest request. Counts and the account name only, never the email. */
export async function logIngest(db: Db, raw: unknown, result: IngestResult, startedAt: Date): Promise<void> {
  await logRun(db, {
    source: "gmail",
    startedAt,
    finishedAt: new Date(),
    result: result === "invalid" ? "error" : "ok",
    counts: result === "saved" ? { fetched: 1, added: 1 } : { fetched: 1, skipped: 1 },
    note: result === "invalid" ? "מייל לא תקין" : "",
    account: parsePayload(raw)?.account,
  });
}
