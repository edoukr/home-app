import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { FetchFn } from "./riseup";
import { ACCOUNT_ERROR, loadRiseupAccount, loadRiseupView, resolveOwner, saveRiseupOwner, runSync, syncMessage, syncOutcome, syncResponse, syncTimeText } from "./riseup-run";

const NOW = new Date("2026-12-04T10:00:00Z");
afterEach(() => vi.restoreAllMocks());

describe("runSync", () => {
  it("is off without a token and does not fetch", async () => {
    const fetchFn = vi.fn<FetchFn>();
    expect(await runSync(createMemoryDb(), {}, fetchFn, NOW)).toEqual({ ok: false, reason: "off" });
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("syncs this month and the one before, against RISEUP_API_BASE", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => new Response(JSON.stringify({ transactions: [] })));
    const result = await runSync(createMemoryDb(), { RISEUP_PAT: " tok ", RISEUP_API_BASE: "http://fake" }, fetchFn, NOW);
    expect(result.ok).toBe(true);
    expect(fetchFn.mock.calls[1][0]).toBe("http://fake/api/external/transactions?cashflowMonth=2026-12");
    expect(fetchFn.mock.calls[1][1].headers.Authorization).toBe("Bearer tok");
  });
  it("defaults to process.env, the real server and the current time", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response(JSON.stringify({ transactions: [] })));
    process.env.RISEUP_PAT = "t";
    const result = await runSync(createMemoryDb(), undefined, undefined);
    delete process.env.RISEUP_PAT;
    expect(result.ok).toBe(true);
    expect(spy).toHaveBeenCalledTimes(2);
  });
  it("treats an empty RISEUP_API_BASE as unset", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => new Response(JSON.stringify({ transactions: [] })));
    await runSync(createMemoryDb(), { RISEUP_PAT: "t", RISEUP_API_BASE: " " }, fetchFn, NOW);
    expect(fetchFn.mock.calls[0][0]).toMatch(/^https:\/\/input\.riseup\.co\.il\//);
  });
});

describe("syncResponse / syncMessage", () => {
  it("returns counts only", () => {
    expect(syncResponse({ ok: true, fetched: 5, added: 2, updated: 1, items: [] })).toEqual({
      status: 200,
      body: { ok: true, fetched: 5, added: 2, updated: 1 },
    });
  });
  it.each([
    ["off", 404],
    ["expired", 502],
    ["rate-limited", 429],
    ["error", 502],
  ] as const)("%s -> %i", (reason, status) => {
    expect(syncResponse({ ok: false, reason })).toEqual({ status, body: { ok: false, reason } });
  });
  it("messages in Hebrew", () => {
    expect(syncMessage({ ok: true, fetched: 1, added: 2, updated: 0, items: [] })).toBe("נוספו 2 תנועות חדשות");
    expect(syncMessage({ ok: true, fetched: 1, added: 0, updated: 0, items: [] })).toBe("אין תנועות חדשות");
    expect(syncMessage({ ok: false, reason: "expired" })).toBe("הסנכרון לא עבד");
    expect(syncMessage({ ok: false, reason: "rate-limited" })).toContain("יותר מדי בקשות");
    expect(syncMessage({ ok: false, reason: "off" })).toContain("לא מוגדר");
    expect(syncMessage({ ok: false, reason: "error" })).toContain("נכשל");
  });
});

describe("syncOutcome", () => {
  it("links to the approvals when something was added", () => {
    expect(syncOutcome({ ok: true, fetched: 9, added: 5, updated: 0, items: [] }, "/settings/riseup")).toEqual({
      text: "נוספו 5 תנועות — לאישור",
      href: "/expenses/inbox?from=%2Fsettings%2Friseup",
    });
    expect(syncOutcome({ ok: true, fetched: 9, added: 1, updated: 0, items: [] }, "/x").text).toBe("נוספה תנועה אחת — לאישור");
  });
  it("no link when nothing was added or the sync failed", () => {
    expect(syncOutcome({ ok: true, fetched: 1, added: 0, updated: 0, items: [] }, "/x")).toEqual({ text: "אין תנועות חדשות", href: "" });
    expect(syncOutcome({ ok: false, reason: "expired" }, "/x")).toEqual({ text: "הסנכרון לא עבד", href: "" });
  });
});

describe("syncTimeText / loadRiseupView", () => {
  it("shows Israeli date words and 24h time", () => {
    expect(syncTimeText("2026-12-04T04:00:00Z", NOW)).toBe("היום · 06:00");
    expect(syncTimeText("2026-12-03T19:30:00Z", NOW)).toBe("אתמול · 21:30");
    expect(syncTimeText("2026-11-01T10:00:00Z", NOW)).toBe("01/11/2026 · 12:00");
  });
  it("is hidden without a token", async () => {
    expect(await loadRiseupView(createMemoryDb(), {}, NOW)).toEqual({ configured: false });
    expect(await loadRiseupView(createMemoryDb())).toEqual({ configured: false });
  });
  it("shows never synced, ok, and expired", async () => {
    const db = createMemoryDb();
    const env = { RISEUP_PAT: "t" };
    expect(await loadRiseupView(db, env, NOW)).toEqual({ configured: true, expired: false, statusText: "עוד לא סונכרן", lastOk: "", owner: "", people: [] });
    await db.repo("settings").set("riseup", { status: "ok", lastSyncAt: "2026-12-04T04:00:00Z", lastOkAt: "2026-12-04T04:00:00Z" });
    expect(await loadRiseupView(db, env, NOW)).toMatchObject({ expired: false, statusText: "הטוקן תקין", lastOk: "עודכן היום · 06:00" });
    await db.repo("settings").set("riseup", { status: "expired", lastSyncAt: "", lastOkAt: "" });
    expect(await loadRiseupView(db, env, NOW)).toMatchObject({ expired: true, statusText: "הטוקן פג", lastOk: "" });
  });
  it("an expired try is a try, not an update", async () => {
    const db = createMemoryDb();
    await db.repo("settings").set("riseup", { status: "expired", lastSyncAt: "2026-12-04T09:05:00Z", lastOkAt: "2026-12-03T19:30:00Z" });
    expect(await loadRiseupView(db, { RISEUP_PAT: "t" }, NOW)).toMatchObject({
      expired: true,
      statusText: "הטוקן פג · ניסיון אחרון היום · 11:05",
      lastOk: "עדכון אחרון שהצליח: אתמול · 21:30",
    });
  });
});

describe("RiseUp owner", () => {
  const people = [
    { email: "a@x.com", name: "עידו" },
    { email: "b@x.com", name: "דנה" },
  ];
  async function seed() {
    const db = createMemoryDb();
    await db.repo("users").set("a@x.com", { name: "Edo Z", displayName: "עידו" });
    await db.repo("users").set("b@x.com", { name: "Dana K" });
    return db;
  }
  const env = { ADMIN_EMAILS: "B@x.com, a@x.com" };

  it("resolveOwner: saved, legacy name match, admin, first person, nobody", () => {
    expect(resolveOwner({ id: "x", owner: "a@x.com" }, people, env.ADMIN_EMAILS)).toBe("a@x.com");
    expect(resolveOwner({ id: "x", owner: "gone@x.com" }, people, env.ADMIN_EMAILS)).toBe("b@x.com");
    expect(resolveOwner({ id: "x", name: " עידו " }, people, "b@x.com")).toBe("a@x.com");
    expect(resolveOwner({ id: "x", name: "עדו" }, people, env.ADMIN_EMAILS)).toBe("b@x.com");
    expect(resolveOwner({ id: "x", name: 5 }, people, "nobody@x.com")).toBe("a@x.com");
    expect(resolveOwner(undefined, people, undefined)).toBe("a@x.com");
    expect(resolveOwner(undefined, [], env.ADMIN_EMAILS)).toBe("");
  });
  it("defaults to the admin, saves a person, shows their name and logs it", async () => {
    const db = await seed();
    expect(await loadRiseupAccount(db, env)).toEqual({ owner: "b@x.com", name: "Dana" });
    expect(await saveRiseupOwner(db, "a@x.com", "b@x.com", NOW, env)).toEqual({ ok: true, owner: "a@x.com" });
    expect(await loadRiseupAccount(db, env)).toEqual({ owner: "a@x.com", name: "עידו" });
    expect(await loadRiseupView(db, { RISEUP_PAT: "t", ...env }, NOW)).toMatchObject({ owner: "a@x.com", people: [{ email: "a@x.com" }, { email: "b@x.com" }] });
    await runSync(db, env, undefined, NOW);
    expect(await db.repo<{ id: string; account: string }>("sync-runs").list()).toMatchObject([{ account: "עידו", owner: "a@x.com" }]);
  });
  it("migrates an old free-text name to the admin, and keeps it when saving nothing", async () => {
    const db = await seed();
    await db.repo("settings").set("riseup-account", { name: "עדו" });
    expect(await loadRiseupAccount(db, env)).toMatchObject({ owner: "b@x.com" });
  });
  it("rejects somebody who is not a person", async () => {
    const db = await seed();
    for (const bad of ["", "nobody@x.com"]) {
      expect(await saveRiseupOwner(db, bad)).toEqual({ ok: false, error: ACCOUNT_ERROR });
    }
  });
  it("reads process.env by default", async () => {
    const db = await seed();
    expect(await loadRiseupAccount(db)).toMatchObject({ owner: "a@x.com" });
    expect(await saveRiseupOwner(db, "b@x.com")).toEqual({ ok: true, owner: "b@x.com" });
  });
});

describe("runSync logs every run", () => {
  const runs = (db: ReturnType<typeof createMemoryDb>) => db.repo<{ id: string } & Record<string, unknown>>("sync-runs").list();
  it("off", async () => {
    const db = createMemoryDb();
    await runSync(db, {}, undefined, NOW);
    expect(await runs(db)).toMatchObject([{ source: "riseup", result: "off", manual: false }]);
  });
  it("ok with counts, manual flag", async () => {
    const db = createMemoryDb();
    const fetchFn = vi.fn<FetchFn>(async () => new Response(JSON.stringify({ transactions: [] })));
    await runSync(db, { RISEUP_PAT: "t" }, fetchFn, NOW, true);
    expect(await runs(db)).toMatchObject([{ result: "ok", manual: true, counts: { fetched: 0, added: 0, updated: 0 } }]);
  });
  it("401 is expired, with no text from the server", async () => {
    const db = createMemoryDb();
    const fetchFn = vi.fn<FetchFn>(async () => new Response("secret", { status: 401 }));
    await runSync(db, { RISEUP_PAT: "t" }, fetchFn, NOW);
    const [r] = await runs(db);
    expect(r).toMatchObject({ result: "expired", counts: {} });
    expect(JSON.stringify(r)).not.toContain("secret");
  });
});
