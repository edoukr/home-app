import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { addStore } from "@/lib/stores";
import { allSenders, ingestMail, logIngest, keyMatches, normalizeMessageId, parsePayload, receiptId, MAX_BODY_CHARS } from "./mail-ingest";
import { listReceipts } from "./receipts";

const mail = {
  gmailId: "g1",
  messageId: "<ABC@mail.x>",
  account: "me",
  from: "Shop <orders@shop.com>",
  subject: "הזמנה",
  date: "2026-12-03T10:00:00Z",
  body: "2 x חלב",
};

async function dbWithStore() {
  const db = createMemoryDb();
  await addStore(db, { name: "חישוק", kind: "אונליין", senders: "orders@shop.com" });
  return db;
}

describe("keyMatches", () => {
  it("accepts the right key, trimmed", () => {
    expect(keyMatches(" k1 ", { MAIL_INGEST_KEY: "k1" })).toBe(true);
  });
  it.each([
    ["wrong", { MAIL_INGEST_KEY: "k1" }],
    [null, { MAIL_INGEST_KEY: "k1" }],
    ["k1", {}],
    ["unset", { MAIL_INGEST_KEY: "unset" }],
    ["", { MAIL_INGEST_KEY: " " }],
  ])("rejects %s", (header, env) => {
    expect(keyMatches(header, env)).toBe(false);
  });
  it("reads process.env by default", () => {
    process.env.MAIL_INGEST_KEY = "zz";
    const ok = keyMatches("zz");
    delete process.env.MAIL_INGEST_KEY;
    expect(ok).toBe(true);
  });
});

describe("parsePayload", () => {
  it("cleans a good payload", () => {
    expect(parsePayload(mail)).toEqual({ ...mail, messageId: "abc@mail.x", date: "2026-12-03T10:00:00.000Z" });
  });
  it("cuts the body and defaults the optional fields", () => {
    const p = parsePayload({ gmailId: "g", from: "a@b.c", date: "2026-12-03", body: "x".repeat(MAX_BODY_CHARS + 5) });
    expect(p?.body).toHaveLength(MAX_BODY_CHARS);
    expect(p).toMatchObject({ messageId: "", account: "", subject: "" });
  });
  it.each([null, "x", { ...mail, from: "" }, { ...mail, gmailId: 1 }, { ...mail, body: 5 }, { ...mail, date: "nope" }, { ...mail, date: 5 }])(
    "rejects %j",
    (raw) => {
      expect(parsePayload(raw)).toBeUndefined();
    },
  );
});

describe("ids", () => {
  it("normalizes a Message-ID", () => {
    expect(normalizeMessageId(" <A@B> ")).toBe("a@b");
  });
  it("uses the Message-ID across accounts, else the Gmail id per account", () => {
    expect(receiptId({ messageId: "a@b", gmailId: "1", account: "me" })).toBe(receiptId({ messageId: "a@b", gmailId: "2", account: "you" }));
    expect(receiptId({ messageId: "", gmailId: "1", account: "me" })).not.toBe(receiptId({ messageId: "", gmailId: "1", account: "you" }));
  });
});

describe("ingestMail", () => {
  const now = new Date("2026-12-04T10:00:00Z");
  it("saves a mail from a store sender as a new receipt", async () => {
    const db = await dbWithStore();
    expect(await ingestMail(db, mail, now)).toBe("saved");
    const [r] = await listReceipts(db);
    expect(r).toMatchObject({ status: "new", text: "2 x חלב", messageId: "abc@mail.x", parsed: null, receivedAt: now.toISOString() });
  });
  it("defaults the time to now", async () => {
    const db = await dbWithStore();
    expect(await ingestMail(db, mail)).toBe("saved");
  });
  it("dedupes the same email from the other mailbox", async () => {
    const db = await dbWithStore();
    await ingestMail(db, mail, now);
    expect(await ingestMail(db, { ...mail, gmailId: "g2", account: "you" }, now)).toBe("duplicate");
    expect(await listReceipts(db)).toHaveLength(1);
  });
  it("drops other senders and bad payloads", async () => {
    const db = await dbWithStore();
    expect(await ingestMail(db, { ...mail, from: "x@evil.com" }, now)).toBe("ignored");
    expect(await ingestMail(db, { nope: 1 }, now)).toBe("invalid");
    expect(await listReceipts(db)).toHaveLength(0);
  });
});

describe("allSenders", () => {
  it("lists every sender once, sorted", async () => {
    const db = await dbWithStore();
    await addStore(db, { name: "ירקן", kind: "חנות", senders: "@green.co.il, orders@shop.com" });
    expect(await allSenders(db)).toEqual(["@green.co.il", "orders@shop.com"]);
  });
});

describe("logIngest", () => {
  const runs = (db: ReturnType<typeof createMemoryDb>) => db.repo<{ id: string } & Record<string, unknown>>("sync-runs").list();
  const mail = { account: "עדו", gmailId: "g", from: "a@b.c", body: "secret body", date: "2026-12-04T10:00:00Z", subject: "secret subject" };
  it("saved is one added", async () => {
    const db = createMemoryDb();
    await logIngest(db, mail, "saved", new Date());
    const [r] = await runs(db);
    expect(r).toMatchObject({ source: "gmail", result: "ok", account: "עדו", counts: { fetched: 1, added: 1 } });
    expect(JSON.stringify(r)).not.toContain("secret");
  });
  it("duplicate and ignored are skipped", async () => {
    const db = createMemoryDb();
    await logIngest(db, mail, "duplicate", new Date());
    await logIngest(db, mail, "ignored", new Date());
    expect(await runs(db)).toMatchObject([{ counts: { skipped: 1 } }, { counts: { skipped: 1 } }]);
  });
  it("invalid is an error with no account", async () => {
    const db = createMemoryDb();
    await logIngest(db, "nope", "invalid", new Date());
    expect(await runs(db)).toMatchObject([{ result: "error", note: "מייל לא תקין", account: "" }]);
  });
});
