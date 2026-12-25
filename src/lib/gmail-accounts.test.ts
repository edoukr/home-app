import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "./db/memory";
import { CONNECT_LINE, connectNote, connectHrefFrom, HOME_MESSAGES, RECONNECT_LINE, dismissConnectLine, loadConnectLine,connectAccount, disconnectAccount, listAccounts, loadGmailView, loadReconnectLine, saveAccount } from "./gmail-accounts";
import { decryptToken } from "./gmail-crypto";

const env = { AUTH_SECRET: "s", AUTH_GOOGLE_ID: "cid", AUTH_GOOGLE_SECRET: "csec" };
const now = new Date("2026-12-04T10:00:00Z");
const res = (body: unknown, ok = true) => ({ ok, json: async () => body }) as Response;

describe("connectAccount", () => {
  it("stores the refresh token encrypted, by lowercase user email", async () => {
    const db = createMemoryDb();
    const f = vi.fn(async (url: string) => (url.endsWith("/token") ? res({ access_token: "a", refresh_token: "REFRESH" }) : res({ emailAddress: "me@gmail.com" })));
    expect(await connectAccount(db, "Me@x.com", "code", "http://x", env, f, now)).toBe("connected");
    const [acc] = await listAccounts(db);
    expect(acc).toMatchObject({ id: "me@x.com", gmail: "me@gmail.com", status: "ok", seen: [], connectedAt: now.toISOString(), backfilledAt: null, backfillCursor: "", backfillCount: 0 });
    expect(JSON.stringify(acc)).not.toContain("REFRESH");
    expect(decryptToken(acc.token, env)).toBe("REFRESH");
  });
  it("defaults to the real clock and process env", async () => {
    Object.assign(process.env, env);
    const db = createMemoryDb();
    const f = vi.fn(async (url: string) => (url.endsWith("/token") ? res({ access_token: "a", refresh_token: "r" }) : res({ emailAddress: "m@g.com" })));
    const out = await connectAccount(db, "m@x.com", "c", "http://x", undefined, f);
    for (const k of Object.keys(env)) delete process.env[k];
    expect(out).toBe("connected");
  });
  it("fails and stores nothing when Google refuses or the address is unknown", async () => {
    const db = createMemoryDb();
    expect(await connectAccount(db, "me@x.com", "c", "http://x", env, async () => res({}, false))).toBe("failed");
    const noProfile = async (url: string) => (url.endsWith("/token") ? res({ access_token: "a", refresh_token: "r" }) : res({}, false));
    expect(await connectAccount(db, "me@x.com", "c", "http://x", env, noProfile)).toBe("failed");
    expect(await listAccounts(db)).toEqual([]);
  });
});

describe("disconnectAccount", () => {
  it("revokes at Google and deletes the doc", async () => {
    const db = createMemoryDb();
    await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
    const f = vi.fn(async () => res({}));
    await disconnectAccount(db, "ME@x.com", env, f);
    expect(f).toHaveBeenCalledOnce();
    expect(String((f.mock.calls[0] as unknown[])[1] && ((f.mock.calls[0] as unknown[])[1] as RequestInit).body)).toBe("token=R");
    expect(await listAccounts(db)).toEqual([]);
  });
  it("still deletes when the token cannot be read", async () => {
    const db = createMemoryDb();
    await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
    const f = vi.fn();
    await disconnectAccount(db, "me@x.com", { AUTH_SECRET: "changed" }, f);
    expect(f).not.toHaveBeenCalled();
    expect(await listAccounts(db)).toEqual([]);
  });
  it("does nothing when not connected, with default env and fetch", async () => {
    await disconnectAccount(createMemoryDb(), "me@x.com");
  });
  it("uses default env and fetch when connected", async () => {
    const db = createMemoryDb();
    process.env.AUTH_SECRET = "s";
    await saveAccount(db, "me@x.com", "R", "g@g.com");
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(res({}));
    await disconnectAccount(db, "me@x.com");
    fetchSpy.mockRestore();
    delete process.env.AUTH_SECRET;
    expect(await listAccounts(db)).toEqual([]);
  });
});

describe("loadGmailView", () => {
  it("shows the three states", async () => {
    const db = createMemoryDb();
    expect(await loadGmailView(db, "me@x.com")).toEqual({ state: "none", text: "לא מחובר", gmail: "", backfill: "" });
    await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
    expect(await loadGmailView(db, "ME@x.com")).toEqual({ state: "connected", text: "מחובר: me@gmail.com", gmail: "me@gmail.com", backfill: "מייבא הזמנות של 60 הימים האחרונים… (0 עד עכשיו)" });
    await db.repo("gmail-accounts").update("me@x.com", { backfillCount: undefined });
    expect((await loadGmailView(db, "me@x.com")).backfill).toContain("(0 עד עכשיו)");
    await db.repo("gmail-accounts").update("me@x.com", { backfillCount: 12 });
    expect((await loadGmailView(db, "me@x.com")).backfill).toContain("(12 עד עכשיו)");
    await db.repo("gmail-accounts").update("me@x.com", { backfilledAt: now.toISOString() });
    expect((await loadGmailView(db, "me@x.com")).backfill).toBe("");
    await db.repo("gmail-accounts").update("me@x.com", { status: "reauth" });
    expect(await loadGmailView(db, "me@x.com")).toMatchObject({ state: "reauth", text: "צריך לחבר מחדש" });
  });
});

describe("loadConnectLine", () => {
  const store = (db: ReturnType<typeof createMemoryDb>, senders: string[]) =>
    db.repo("stores").create({ name: "ש", kind: "חנות", website: "", note: "", categories: [], isProjectDefault: false, senders, createdAt: now.toISOString() });
  it("shows only for a person with no Gmail, not dismissed, while a store has senders", async () => {
    const db = createMemoryDb();
    expect(await loadConnectLine(db, undefined, env)).toBeUndefined();
    expect(await loadConnectLine(db, "me@x.com", env)).toBeUndefined();
    await store(db, []);
    expect(await loadConnectLine(db, "me@x.com", env)).toBeUndefined();
    await store(db, ["a@shop.com"]);
    expect(await loadConnectLine(db, "ME@x.com", env)).toEqual(CONNECT_LINE);
    expect(await loadConnectLine(db, "me@x.com", {})).toBeUndefined();
    await dismissConnectLine(db, "ME@x.com", now);
    expect(await loadConnectLine(db, "me@x.com", env)).toBeUndefined();
    expect(await loadConnectLine(db, "you@x.com", env)).toEqual(CONNECT_LINE);
    await saveAccount(db, "you@x.com", "R", "y@gmail.com", env, now);
    expect(await loadConnectLine(db, "you@x.com", env)).toBeUndefined();
  });
  it("dismiss uses the real clock by default", async () => {
    const db = createMemoryDb();
    await dismissConnectLine(db, "me@x.com");
    expect(await db.repo("gmail-prompts").get("me@x.com")).toBeTruthy();
  });
  it("has home messages", () => {
    expect(HOME_MESSAGES.connected).toBe("המייל חובר");
  });
});

describe("loadReconnectLine", () => {
  it("shows only when the user's own connection needs them", async () => {
    const db = createMemoryDb();
    expect(await loadReconnectLine(db, undefined, env)).toBeUndefined();
    expect(await loadReconnectLine(db, "me@x.com", env)).toBeUndefined();
    await saveAccount(db, "me@x.com", "R", "me@gmail.com", env, now);
    expect(await loadReconnectLine(db, "me@x.com", env)).toBeUndefined();
    await db.repo("gmail-accounts").update("me@x.com", { status: "reauth" });
    expect(await loadReconnectLine(db, "ME@x.com", env)).toEqual(RECONNECT_LINE);
    expect(await loadReconnectLine(db, "other@x.com", env)).toBeUndefined();
    expect(await loadReconnectLine(db, "me@x.com", {})).toBeUndefined();
  });
});

describe("connectHrefFrom", () => {
  it("starts the connect flow and returns to the given screen", () => {
    expect(connectHrefFrom("/expenses")).toBe("/api/gmail/connect?from=%2Fexpenses");
    expect(connectHrefFrom("/")).toBe(CONNECT_LINE.href);
  });
});

describe("connectNote", () => {
  it.each([
    ["connected", {}],
    ["disconnected", {}],
    ["failed", { text: "החיבור נכשל, נסו שוב" }],
    ["denied", { text: "החיבור בוטל" }],
  ])("%s", (key, note) => {
    expect(connectNote(key)).toEqual(note);
  });
  it.each([[undefined], [""], ["other"]])("ignores %s", (key) => {
    expect(connectNote(key)).toBeUndefined();
  });
});
