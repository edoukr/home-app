import { createHash } from "node:crypto";
import type { Db } from "@/lib/db";
import { COLLECTION, type Receipt } from "@/lib/receipts";
import { listStores, storeForSender } from "@/lib/stores";

export const MAX_BODY_CHARS = 50_000;
export const MAX_FIELD_CHARS = 300;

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

/** Strict check of a mail from Gmail. undefined when it is not a usable email. */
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
