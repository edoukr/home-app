import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "./db/memory";
import { listAccounts, saveAccount, type GmailAccount } from "./gmail-accounts";
import { getMessage, htmlToText, listIds, messageBody, runGmail, searchQuery, syncAccount, toPayload, MAX_PER_RUN, type GmailMessage } from "./gmail-sync";
import { listReceipts } from "./receipts";
import { addStore } from "./stores";

const env = { AUTH_SECRET: "s", AUTH_GOOGLE_ID: "cid", AUTH_GOOGLE_SECRET: "csec" };
const now = new Date("2026-12-04T10:00:00Z");
const b64 = (s: string) => Buffer.from(s).toString("base64url");
const res = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

function message(id: string, extra: Partial<GmailMessage> = {}): GmailMessage {
  return {
    id,
    internalDate: String(now.getTime()),
    payload: {
      mimeType: "multipart/alternative",
      headers: [
        { name: "From", value: "Shop <orders@shop.com>" },
        { name: "Subject", value: "הזמנה" },
        { name: "Message-ID", value: `<${id}@mail.x>` },
        { name: "Date", value: "Thu, 3 Dec 2026 10:00:00 +0200" },
      ],
      parts: [{ mimeType: "text/plain", body: { data: b64("חלב x2") } }],
    },
    ...extra,
  };
}

/** A fake Google + Gmail. */
function fake(opts: { ids?: string[]; grant?: "ok" | "invalid_grant" | "error"; listOk?: boolean; failGet?: string[]; body?: (id: string) => GmailMessage } = {}) {
  const ids = opts.ids ?? ["m1"];
  return vi.fn(async (url: string) => {
    if (url.endsWith("/token")) {
      if (opts.grant === "invalid_grant") return res({ error: "invalid_grant" }, false);
      return opts.grant === "error" ? res({}, false) : res({ access_token: "acc" });
    }
    if (url.includes("/messages?")) return opts.listOk === false ? res({}, false) : res({ messages: ids.map((id) => ({ id })), junk: 1 });
    const id = decodeURIComponent(url.split("/messages/")[1].split("?")[0]);
    if (opts.failGet?.includes(id)) return res({}, false);
    return res((opts.body ?? message)(id));
  });
}

async function setup(senders = "orders@shop.com") {
  const db = createMemoryDb();
  await addStore(db, { name: "חישוק", kind: "אונליין", senders });
  await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
  await db.repo("users").set("me@x.com", { name: "עדו כהן" });
  return db;
}
const runs = (db: ReturnType<typeof createMemoryDb>) => db.repo<{ id: string } & Record<string, unknown>>("sync-runs").list();

describe("message parsing", () => {
  it("builds the search", () => {
    expect(searchQuery(["a@b.com", "@c.co.il"])).toBe("from:(a@b.com OR c.co.il) newer_than:3d");
  });
  it("prefers plain text, then html as text", () => {
    expect(messageBody(message("1"))).toBe("חלב x2");
    const html: GmailMessage = { id: "2", payload: { mimeType: "multipart/mixed", parts: [{ mimeType: "multipart/alternative", parts: [{ mimeType: "text/html", body: { data: b64("<style>x{}</style><p>a&nbsp;&amp;&lt;b&gt;</p>") } }] }] } };
    expect(messageBody(html)).toBe("a &<b>");
    const blank: GmailMessage = { id: "3", payload: { mimeType: "text/plain", body: { data: b64("  ") }, parts: [{ mimeType: "text/html", body: { data: b64("<b>x</b>") } }] } };
    expect(messageBody(blank)).toBe("x");
    expect(messageBody({ id: "4" })).toBe("");
    expect(messageBody({ id: "5", payload: { mimeType: "text/plain" } })).toBe("");
    expect(htmlToText("<script>1</script>hi")).toBe("hi");
  });
  it("maps headers, with the internal date first", () => {
    expect(toPayload(message("1"), "עדו")).toEqual({
      gmailId: "1", messageId: "<1@mail.x>", account: "עדו", from: "Shop <orders@shop.com>", subject: "הזמנה", date: now.toISOString(), body: "חלב x2",
    });
    expect(toPayload(message("1", { internalDate: undefined }), "a").date).toBe("Thu, 3 Dec 2026 10:00:00 +0200");
    expect(toPayload({ id: "9" }, "a")).toMatchObject({ messageId: "", from: "", date: "" });
  });
});

describe("Gmail calls", () => {
  it("listIds and getMessage return undefined on failure", async () => {
    expect(await listIds("t", "q", {}, fake({ listOk: false }))).toBeUndefined();
    expect(await listIds("t", "q", {}, async () => res({}))).toEqual([]);
    expect(await listIds("t", "q", {}, async () => res({ messages: [{ id: 1 }] }))).toEqual([]);
    expect(await listIds("t", "q", {}, vi.fn().mockRejectedValue(new Error("down")))).toBeUndefined();
    expect(await getMessage("t", "x", {}, fake({ failGet: ["x"] }))).toBeUndefined();
    expect(await getMessage("t", "x", {}, fake())).toMatchObject({ id: "x" });
  });
});

describe("syncAccount", () => {
  const account = async (db: ReturnType<typeof createMemoryDb>) => (await listAccounts(db))[0];
  it("saves new mails and remembers their ids", async () => {
    const db = await setup();
    const f = fake({ ids: ["m1", "m2"] });
    const out = await syncAccount(db, await account(db), "עדו", ["orders@shop.com"], env, f, now);
    expect(out).toEqual({ result: "ok", counts: { fetched: 2, added: 2, skipped: 0 }, note: "" });
    expect(await listReceipts(db)).toHaveLength(2);
    expect((await account(db)).seen).toEqual(["m1", "m2"]);
    const again = await syncAccount(db, await account(db), "עדו", ["orders@shop.com"], env, f, now);
    expect(again.counts).toEqual({ fetched: 0, added: 0, skipped: 0 });
    expect(f.mock.calls.filter(([u]) => String(u).includes("/messages/"))).toHaveLength(2);
  });
  it("skips duplicates and other senders", async () => {
    const db = await setup();
    const other = (id: string) => message(id, id === "m2" ? {} : {});
    const f = fake({ ids: ["m1", "m2"], body: (id) => (id === "m2" ? { ...other(id), payload: { ...message(id).payload, headers: [{ name: "From", value: "x@evil.com" }] } } : message(id)) });
    const out = await syncAccount(db, await account(db), "עדו", ["orders@shop.com"], env, f, now);
    expect(out.counts).toEqual({ fetched: 2, added: 1, skipped: 1 });
  });
  it("takes at most 20 per run and keeps only the newest ids", async () => {
    const db = await setup();
    const ids = Array.from({ length: 30 }, (_, i) => `m${i}`);
    const out = await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ ids }), now);
    expect(out.counts.fetched).toBe(MAX_PER_RUN);
    await db.repo<GmailAccount>("gmail-accounts").update("me@x.com", { seen: Array.from({ length: 400 }, (_, i) => `s${i}`) });
    await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ ids: ["new1"] }), now);
    const seen = (await account(db)).seen;
    expect(seen).toHaveLength(300);
    expect(seen.at(-1)).toBe("new1");
  });
  it("reports a mail that could not be read and retries it next time", async () => {
    const db = await setup();
    const out = await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ ids: ["m1", "m2"], failGet: ["m2"] }), now);
    expect(out).toMatchObject({ result: "error", counts: { fetched: 1, added: 1 } });
    expect((await account(db)).seen).toEqual(["m1"]);
  });
  it("invalid_grant marks the account for reconnect", async () => {
    const db = await setup();
    const out = await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ grant: "invalid_grant" }), now);
    expect(out).toEqual({ result: "expired", counts: {}, note: "צריך לחבר מחדש" });
    expect((await account(db)).status).toBe("reauth");
    const f = fake();
    expect((await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, f, now)).result).toBe("expired");
    expect(f).not.toHaveBeenCalled();
  });
  it("an unreadable token (AUTH_SECRET changed) also needs a reconnect", async () => {
    const db = await setup();
    const out = await syncAccount(db, await account(db), "a", ["orders@shop.com"], { ...env, AUTH_SECRET: "new" }, fake(), now);
    expect(out.result).toBe("expired");
    expect((await account(db)).status).toBe("reauth");
  });
  it("other Google errors are plain errors, not a reconnect", async () => {
    const db = await setup();
    expect((await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ grant: "error" }), now)).result).toBe("error");
    expect((await account(db)).status).toBe("ok");
    expect((await syncAccount(db, await account(db), "a", ["orders@shop.com"], env, fake({ listOk: false }), now)).result).toBe("error");
  });
  it("does not call Gmail when no store has senders", async () => {
    const db = await setup();
    const f = fake();
    const out = await syncAccount(db, await account(db), "a", [], env, f, now);
    expect(out.result).toBe("ok");
    expect(f.mock.calls.every(([u]) => String(u).endsWith("/token"))).toBe(true);
  });
});

describe("runGmail", () => {
  const model = vi.fn(async () => ({ store: "חישוק", date: "2026-12-04", total: 5000, items: [{ name: "חלב", quantity: 2, unit: "", price: null }] }));
  it("syncs each account, logs one run with the first name, then parses receipts", async () => {
    const db = await setup();
    const out = await runGmail(db, env, fake(), now, true, model);
    expect(out).toEqual({ accounts: 1, ok: true, fetched: 1, added: 1 });
    const [run] = await runs(db);
    expect(run).toMatchObject({ source: "gmail", result: "ok", account: "עדו", manual: true, counts: { fetched: 1, added: 1, skipped: 0 } });
    expect(JSON.stringify(run)).not.toContain("חלב");
    expect(model).toHaveBeenCalled();
    expect((await listReceipts(db))[0]).toMatchObject({ status: "parsed", account: "עדו" });
  });
  it("does nothing without accounts", async () => {
    const db = createMemoryDb();
    expect(await runGmail(db, env, fake(), now, false, model)).toEqual({ accounts: 0, ok: true, fetched: 0, added: 0 });
    expect(await runs(db)).toEqual([]);
  });
  it("logs a dead connection once, not every run", async () => {
    const db = await setup();
    const f = fake({ grant: "invalid_grant" });
    expect((await runGmail(db, env, f, now, false, model)).ok).toBe(false);
    await runGmail(db, env, f, now, false, model);
    expect(await runs(db)).toMatchObject([{ result: "expired", note: "צריך לחבר מחדש" }]);
  });
  it("an account that throws becomes an error run and does not stop the rest", async () => {
    const db = await setup();
    const broken = fake({ body: (id) => ({ id, payload: { headers: "x" } }) as never });
    const out = await runGmail(db, env, broken, now, false, model);
    expect(out.ok).toBe(false);
    expect(await runs(db)).toMatchObject([{ result: "error" }]);
  });
  it("never throws when the database fails", async () => {
    const db = { repo: () => { throw new Error("db down"); } };
    expect(await runGmail(db as never, env, fake(), now, false, model)).toMatchObject({ ok: false });
  });
  it("uses the defaults (process env, fetch, Gemini)", async () => {
    const db = createMemoryDb();
    expect(await runGmail(db)).toMatchObject({ accounts: 0 });
  });
});
