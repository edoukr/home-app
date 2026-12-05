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
function fake(opts: { ids?: string[]; grant?: "ok" | "invalid_grant" | "error"; listOk?: boolean; pages?: string[][]; failGet?: string[]; body?: (id: string) => GmailMessage } = {}) {
  const ids = opts.ids ?? ["m1"];
  return vi.fn(async (url: string) => {
    if (url.endsWith("/token")) {
      if (opts.grant === "invalid_grant") return res({ error: "invalid_grant" }, false);
      return opts.grant === "error" ? res({}, false) : res({ access_token: "acc" });
    }
    if (url.includes("newer_than%3A60d") && opts.pages) {
      const token = new URL(url).searchParams.get("pageToken");
      const i = token ? Number(token.slice(1)) : 0;
      return res({ messages: opts.pages[i].map((id) => ({ id })), ...(i + 1 < opts.pages.length ? { nextPageToken: `p${i + 1}` } : {}) });
    }
    if (url.includes("/messages?")) return opts.listOk === false ? res({}, false) : res({ messages: ids.map((id) => ({ id })), junk: 1 });
    const id = decodeURIComponent(url.split("/messages/")[1].split("?")[0]);
    if (opts.failGet?.includes(id)) return res({}, false);
    return res((opts.body ?? message)(id));
  });
}

async function setup(senders = "orders@shop.com", backfilled = true) {
  const db = createMemoryDb();
  await addStore(db, { name: "חישוק", kind: "אונליין", senders });
  await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
  await db.repo("users").set("me@x.com", { name: "עדו כהן" });
  if (backfilled) await db.repo<GmailAccount>("gmail-accounts").update("me@x.com", { backfilledAt: now.toISOString() });
  return db;
}
const runs = (db: ReturnType<typeof createMemoryDb>) => db.repo<{ id: string } & Record<string, unknown>>("sync-runs").list();

describe("message parsing", () => {
  it("builds the search", () => {
    expect(searchQuery(["a@b.com", "@c.co.il"])).toBe("from:(a@b.com OR c.co.il) newer_than:3d");
    expect(searchQuery(["a@b.com"], "60d")).toBe("from:(a@b.com) newer_than:60d");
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
    expect(out).toMatchObject({ result: "ok", counts: { fetched: 2, added: 2, skipped: 0 }, note: "" });
    const receipts = await listReceipts(db);
    expect(out.items).toEqual(
      expect.arrayContaining(receipts.map((r) => ({ kind: "mail", id: r.id, subject: r.subject, date: r.sentAt }))),
    );
    expect(out.items).toHaveLength(2);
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

describe("backfill", () => {
  const account = async (db: ReturnType<typeof createMemoryDb>) => (await listAccounts(db))[0];
  const step = async (db: ReturnType<typeof createMemoryDb>, f: ReturnType<typeof fake>) =>
    syncAccount(db, await account(db), "עדו", ["orders@shop.com"], env, f, now);
  const pages = [["a3", "a2", "a1"], ["b2", "b1"], []];

  it("reads one page per run, oldest first, then is done", async () => {
    const db = await setup("orders@shop.com", false);
    const f = fake({ ids: [], pages });
    const first = await step(db, f);
    expect(first.counts).toEqual({ fetched: 0, added: 0, skipped: 0 });
    expect(first.backfill).toMatchObject({ result: "ok", counts: { fetched: 3, added: 3, skipped: 0 }, note: "השלמה (3 עד עכשיו)" });
    expect(first.backfill?.items).toHaveLength(3);
    expect((await account(db)).seen).toEqual(["a1", "a2", "a3"]);
    expect(await account(db)).toMatchObject({ backfillCursor: "p1", backfillCount: 3 });
    expect((await account(db)).backfilledAt).toBeNull();
    expect((await step(db, f)).backfill?.counts.fetched).toBe(2);
    expect(await account(db)).toMatchObject({ backfillCursor: "p2", backfillCount: 5 });
    const last = await step(db, f);
    expect(last.backfill).toMatchObject({ result: "ok", counts: { fetched: 0 } });
    expect((await account(db)).backfilledAt).toBe(now.toISOString());
    expect(await listReceipts(db)).toHaveLength(5);
    const calls = f.mock.calls.length;
    expect((await step(db, f)).backfill).toBeUndefined();
    expect(f.mock.calls.slice(calls).every(([u]) => !String(u).includes("60d"))).toBe(true);
  });
  it("an account without the fields (connected before) gets a backfill", async () => {
    const db = await setup("orders@shop.com", false);
    await db.repo("gmail-accounts").set("me@x.com", { ...(await account(db)), backfilledAt: undefined, backfillCursor: undefined, backfillCount: undefined });
    expect((await step(db, fake({ ids: [], pages }))).backfill?.counts.fetched).toBe(3);
  });
  it("takes at most 20 per run and stays on the page until it is read", async () => {
    const db = await setup("orders@shop.com", false);
    const ids = Array.from({ length: 30 }, (_, i) => `n${i}`);
    const f = fake({ ids: [], pages: [ids] });
    expect((await step(db, f)).backfill?.counts.fetched).toBe(MAX_PER_RUN);
    expect((await account(db)).backfilledAt).toBeNull();
    expect((await account(db)).backfillCursor).toBe("");
    expect((await account(db)).seen[0]).toBe("n29");
    expect((await step(db, f)).backfill?.counts.fetched).toBe(10);
    expect((await account(db)).backfilledAt).toBe(now.toISOString());
  });
  it("a mail that cannot be read keeps the page for the next run", async () => {
    const db = await setup("orders@shop.com", false);
    const out = await step(db, fake({ ids: [], pages: [["x2", "x1"]], failGet: ["x2"] }));
    expect(out.backfill).toMatchObject({ result: "error", counts: { fetched: 1, added: 1, skipped: 0 }, note: "השלמה: חלק מהמיילים לא נקראו" });
    expect(out.backfill?.items).toHaveLength(1);
    expect((await account(db)).backfilledAt).toBeNull();
    expect(await account(db)).toMatchObject({ backfillCount: 1, backfillCursor: "" });
  });
  it("a failed list call is an error and changes nothing", async () => {
    const db = await setup("orders@shop.com", false);
    const f = vi.fn(async (url: string) => (url.endsWith("/token") ? res({ access_token: "acc" }) : url.includes("newer_than%3A60d") ? res({}, false) : res({ messages: [] })));
    expect((await step(db, f as never)).backfill).toEqual({ result: "error", counts: {}, note: "השלמה: קריאת המיילים נכשלה" });
    expect((await account(db)).backfilledAt).toBeNull();
  });
  it("is not run when no store has senders", async () => {
    const db = await setup("orders@shop.com", false);
    expect((await syncAccount(db, await account(db), "a", [], env, fake(), now)).backfill).toBeUndefined();
  });
  it("runGmail logs it as its own run and adds its counts", async () => {
    const db = await setup("orders@shop.com", false);
    const model = vi.fn(async () => null);
    const out = await runGmail(db, env, fake({ ids: [], pages }), now, false, model as never);
    expect(out).toEqual({ accounts: 1, ok: true, fetched: 3, added: 3 });
    const all = await runs(db);
    expect(all).toHaveLength(2);
    expect(all).toContainEqual(expect.objectContaining({ note: "השלמה (3 עד עכשיו)", counts: { fetched: 3, added: 3, skipped: 0 } }));
  });
  it("runGmail reports a failed backfill", async () => {
    const db = await setup("orders@shop.com", false);
    const out = await runGmail(db, env, fake({ ids: [], pages: [["x1"]], failGet: ["x1"] }), now, false, vi.fn() as never);
    expect(out.ok).toBe(false);
  });
});

describe("runGmail Vertex counter", () => {
  it("counts every Gemini call of the default model", async () => {
    const db = await setup();
    const base = fake();
    const parsed = { store: "חישוק", date: "2026-12-04", total: 5000, items: [] };
    const answer = { candidates: [{ content: { parts: [{ text: JSON.stringify(parsed) }] } }] };
    const f = vi.fn(async (url: string) => (url.includes(":generateContent") ? res(answer) : base(url)));
    await runGmail(db, { ...env, GEMINI_API_BASE: "http://fake" }, f as never, now);
    expect(await db.repo("vertex-calls").list()).toEqual([{ id: "2026-12-04", day: "2026-12-04", count: 1 }]);
  });
});

describe("runGmail", () => {
  const model =vi.fn(async () => ({ store: "חישוק", date: "2026-12-04", total: 5000, items: [{ name: "חלב", quantity: 2, unit: "", price: null }] }));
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
