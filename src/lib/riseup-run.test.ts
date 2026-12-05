import { afterEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { FetchFn } from "./riseup";
import { ACCOUNT_ERROR, loadRiseupAccount, loadRiseupView, saveRiseupAccount, runSync, syncMessage, syncResponse, syncTimeText } from "./riseup-run";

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
    expect(await loadRiseupView(db, env, NOW)).toEqual({ configured: true, expired: false, statusText: "עוד לא סונכרן", lastOk: "", account: "עדו" });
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

describe("RiseUp account", () => {
  it("defaults to the admin, saves a new name, and logs it", async () => {
    const db = createMemoryDb();
    expect(await loadRiseupAccount(db)).toBe("עדו");
    expect(await saveRiseupAccount(db, "  דפנה ")).toEqual({ ok: true, name: "דפנה" });
    expect(await loadRiseupAccount(db)).toBe("דפנה");
    expect(await loadRiseupView(db, { RISEUP_PAT: "t" }, NOW)).toMatchObject({ account: "דפנה" });
    await runSync(db, {}, undefined, NOW);
    expect(await db.repo<{ id: string; account: string }>("sync-runs").list()).toMatchObject([{ account: "דפנה" }]);
  });
  it("rejects empty, long and email names", async () => {
    const db = createMemoryDb();
    for (const bad of ["", "   ", "x".repeat(21), "a@b.com"]) {
      expect(await saveRiseupAccount(db, bad)).toEqual({ ok: false, error: ACCOUNT_ERROR });
    }
    expect(await loadRiseupAccount(db)).toBe("עדו");
  });
  it("falls back to the default for a bad stored value", async () => {
    const db = createMemoryDb();
    await db.repo("settings").set("riseup-account", { name: 5 });
    expect(await loadRiseupAccount(db)).toBe("עדו");
    await db.repo("settings").set("riseup-account", { name: "a@b.com" });
    expect(await loadRiseupAccount(db)).toBe("עדו");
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
