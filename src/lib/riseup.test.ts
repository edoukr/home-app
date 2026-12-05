import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Expense } from "@/lib/expenses";
import {
  cleanText,
  guessCategory,
  installmentText,
  isLikelyDuplicate,
  loadRiseupState,
  parseTransaction,
  riseupConfigured,
  syncRiseup,
  type BankTransaction,
  type FetchFn,
  sameFields,
} from "./riseup";

const NOW = new Date("2026-12-04T10:00:00Z");

function raw(over: Record<string, unknown> = {}) {
  return {
    transactionId: "t1",
    transactionDate: "2026-12-03T00:00:00.000Z",
    businessName: "שופרסל",
    amount: 123.456,
    isIncome: false,
    isExcluded: false,
    categoryLabel: "סופר",
    accountNickname: "ויזה",
    ...over,
  };
}

function reply(status: number, body: unknown = {}): Response {
  return new Response(JSON.stringify(body), { status });
}

describe("riseupConfigured", () => {
  it("needs a non-empty token", () => {
    expect(riseupConfigured({})).toBe(false);
    expect(riseupConfigured({ RISEUP_PAT: "  " })).toBe(false);
    expect(riseupConfigured({ RISEUP_PAT: "unset" })).toBe(false);
    expect(riseupConfigured({ RISEUP_PAT: "x" })).toBe(true);
    process.env.RISEUP_PAT = "y";
    expect(riseupConfigured()).toBe(true);
    delete process.env.RISEUP_PAT;
  });
});

describe("cleanText", () => {
  it("drops control and invisible characters, trims and shortens", () => {
    expect(cleanText("  a\nb‮c  d ")).toBe("a b c d");
    expect(cleanText("x".repeat(300))).toHaveLength(100);
    expect(cleanText(5)).toBe("");
    expect(cleanText(undefined)).toBe("");
  });
  it("keeps markup as plain text (it is escaped when shown)", () => {
    expect(cleanText("<b>hi</b>")).toBe("<b>hi</b>");
  });
});

describe("guessCategory", () => {
  it.each([
    ["מכולת", "מכולת"],
    ["סופרמרקט", "מכולת"],
    ["מסעדות ובתי קפה", "אוכל בחוץ"],
    ["חשמל", "חשבונות"],
    ["דלק וחניה", "רכב"],
    ["בריאות", "בריאות"],
    ["קולנוע", "בילויים"],
    ["ריהוט", "בית"],
    ["משהו אחר לגמרי", "אחר"],
    ["", "אחר"],
  ])("%s -> %s", (label, expected) => {
    expect(guessCategory(label)).toBe(expected);
  });
});

describe("installmentText", () => {
  it("shows n/total only for installments", () => {
    expect(installmentText({ isInstallment: false })).toBe("");
    expect(installmentText({ isInstallment: true, installmentNumber: 2, totalNumberOfInstallments: 6 })).toBe("2/6");
    expect(installmentText({ isInstallment: true, installmentNumber: 1, totalNumberOfPayments: 3 })).toBe("1/3");
    expect(installmentText({ isInstallment: true, installmentNumber: 0, totalNumberOfInstallments: 3 })).toBe("");
    expect(installmentText({ isInstallment: true, installmentNumber: "1", totalNumberOfInstallments: 3 })).toBe("");
    expect(installmentText({ isInstallment: true, installmentNumber: 1 })).toBe("");
  });
});

describe("parseTransaction", () => {
  it("converts money to agorot and the date to Israel's day", () => {
    expect(parseTransaction(raw())).toEqual({
      id: "t1",
      date: "2026-12-03",
      businessName: "שופרסל",
      amount: 12346,
      categoryLabel: "סופר",
      category: "מכולת",
      installment: "",
      accountNickname: "ויזה",
    });
  });
  it("uses the size of a negative amount", () => {
    expect(parseTransaction(raw({ amount: -10 }))?.amount).toBe(1000);
  });
  it.each([
    ["income", { isIncome: true }],
    ["excluded", { isExcluded: true }],
    ["no id", { transactionId: " " }],
    ["id with slash", { transactionId: "a/b" }],
    ["id not text", { transactionId: 5 }],
    ["amount text", { amount: "5" }],
    ["amount NaN", { amount: NaN }],
    ["zero", { amount: 0 }],
    ["too big", { amount: 99_999_999 }],
    ["bad date", { transactionDate: "nope" }],
    ["no date", { transactionDate: undefined }],
  ])("skips %s", (_name, over) => {
    expect(parseTransaction(raw(over))).toBeUndefined();
  });
  it("skips things that are not objects", () => {
    expect(parseTransaction(null)).toBeUndefined();
    expect(parseTransaction("x")).toBeUndefined();
  });
});

describe("isLikelyDuplicate", () => {
  const e = (amount: number, date: string): Expense =>
    ({ id: "e", amount, date, category: "אחר", note: "", paidBy: "a", createdAt: "" });
  it("matches same amount within 2 days", () => {
    const tx = { amount: 500, date: "2026-12-03" };
    expect(isLikelyDuplicate(tx, [e(500, "2026-12-01")])).toBe(true);
    expect(isLikelyDuplicate(tx, [e(500, "2026-12-05")])).toBe(true);
    expect(isLikelyDuplicate(tx, [e(500, "2026-11-30")])).toBe(false);
    expect(isLikelyDuplicate(tx, [e(500, "2026-12-06")])).toBe(false);
    expect(isLikelyDuplicate(tx, [e(501, "2026-12-03")])).toBe(false);
    expect(isLikelyDuplicate(tx, [])).toBe(false);
  });
});

describe("syncRiseup", () => {
  let db: ReturnType<typeof createMemoryDb>;
  let log: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    db = createMemoryDb();
    log = vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  const run = (fetchFn: FetchFn, extra = {}) =>
    syncRiseup(db, { month: "2026-12", token: "secret-token", fetchFn, now: NOW, ...extra });
  const txs = () => db.repo<BankTransaction>("bank-transactions");

  it("asks for this and the previous month with the token", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => reply(200, { transactions: [] }));
    const result = await run(fetchFn, { apiBase: "http://fake" });
    expect(result).toEqual({ ok: true, fetched: 0, added: 0, updated: 0, items: [] });
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([
      "http://fake/api/external/transactions?cashflowMonth=2026-11",
      "http://fake/api/external/transactions?cashflowMonth=2026-12",
    ]);
    expect(fetchFn.mock.calls[0][1].headers.Authorization).toBe("Bearer secret-token");
    expect(await loadRiseupState(db)).toEqual({ status: "ok", lastSyncAt: NOW.toISOString(), lastOkAt: NOW.toISOString() });
  });

  it("uses the default server and fetch when not injected", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(reply(200, { transactions: [] }));
    await syncRiseup(db, { month: "2026-12", token: "t" });
    expect(String(spy.mock.calls[0][0])).toBe("https://input.riseup.co.il/api/external/transactions?cashflowMonth=2026-11");
  });

  it("stores new ones as pending and skips income and excluded", async () => {
    const fetchFn: FetchFn = async (url) =>
      reply(200, {
        transactions: url.endsWith("2026-11")
          ? [raw({ transactionId: "a" }), raw({ transactionId: "inc", isIncome: true })]
          : [raw({ transactionId: "b", isInstallment: true, installmentNumber: 1, totalNumberOfInstallments: 3 }), raw({ transactionId: "x", isExcluded: true })],
      });
    const item = (id: string) => ({ kind: "bank", id, business: "שופרסל", amount: 12346, date: "2026-12-03", category: "מכולת", duplicate: false, change: "new" });
    expect(await run(fetchFn)).toEqual({ ok: true, fetched: 4, added: 2, updated: 0, items: [item("a"), item("b")] });
    const all = await txs().list();
    expect(all.map((t) => t.id).sort()).toEqual(["a", "b"]);
    expect(all.every((t) => t.status === "pending" && t.expenseId === "")).toBe(true);
    expect(all.find((t) => t.id === "b")?.installment).toBe("1/3");
  });

  it("never overwrites the status of an existing one, refreshes pending ones", async () => {
    await txs().set("done", { ...(parseTransaction(raw({ transactionId: "done" })) as object), status: "approved", likelyDuplicate: false, expenseId: "e1", syncedAt: "" } as never);
    await txs().set("wait", { ...(parseTransaction(raw({ transactionId: "wait", amount: 1 })) as object), status: "pending", likelyDuplicate: false, expenseId: "", syncedAt: "" } as never);
    const fetchFn: FetchFn = async () =>
      reply(200, { transactions: [raw({ transactionId: "done", amount: 999 }), raw({ transactionId: "wait", amount: 7 })] });
    const result = await run(fetchFn);
    expect(result).toMatchObject({ ok: true, fetched: 4, added: 0, updated: 1 });
    expect(result.ok && result.items).toEqual([
      { kind: "bank", id: "wait", business: "שופרסל", amount: 700, date: "2026-12-03", category: "מכולת", duplicate: false, change: "updated" },
    ]);
    expect((await txs().get("done"))?.status).toBe("approved");
    expect((await txs().get("done"))?.amount).toBe(12346);
    const wait = await txs().get("wait");
    expect(wait?.status).toBe("pending");
    expect(wait?.amount).toBe(700);
  });

  it("writes nothing when a pending one has not changed", async () => {
    const fetchFn: FetchFn = async () => reply(200, { transactions: [raw({ transactionId: "same" })] });
    expect(await run(fetchFn)).toMatchObject({ added: 1, updated: 0 });
    const set = vi.spyOn(txs(), "set");
    expect(await run(fetchFn)).toMatchObject({ added: 0, updated: 0 });
    expect(set).not.toHaveBeenCalled();
  });

  it("sameFields ignores the sync time only", () => {
    expect(sameFields({ a: 1, syncedAt: "x" }, { a: 1, syncedAt: "y" })).toBe(true);
    expect(sameFields({ a: 1 }, { a: 2 })).toBe(false);
  });

  it("marks a likely duplicate of a manual expense, but not of one made by an approval", async () => {
    const expenses = db.repo<Expense>("expenses");
    await expenses.set("manual", { amount: 5000, category: "אחר", note: "", date: "2026-12-02", paidBy: "a", createdAt: "" });
    const fromBank = await expenses.create({ amount: 7000, category: "אחר", note: "", date: "2026-12-03", paidBy: "a", createdAt: "" });
    await txs().set("old", { ...(parseTransaction(raw({ transactionId: "old", amount: 70 })) as object), status: "approved", likelyDuplicate: false, expenseId: fromBank.id, syncedAt: "" } as never);
    const fetchFn: FetchFn = async (url) =>
      reply(200, {
        transactions: url.endsWith("2026-12")
          ? [raw({ transactionId: "dup", amount: 50 }), raw({ transactionId: "same", amount: 70 }), raw({ transactionId: "far", amount: 50, transactionDate: "2026-12-20T00:00:00Z" })]
          : [],
      });
    await run(fetchFn);
    expect((await txs().get("dup"))?.likelyDuplicate).toBe(true);
    expect((await txs().get("same"))?.likelyDuplicate).toBe(false);
    expect((await txs().get("far"))?.likelyDuplicate).toBe(false);
  });

  it("saves 'expired' on 401 and does not log the token", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => reply(401));
    expect(await run(fetchFn)).toEqual({ ok: false, reason: "expired" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(await loadRiseupState(db)).toEqual({ status: "expired", lastSyncAt: NOW.toISOString(), lastOkAt: "" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });

  it("stops and logs on 429, keeping the old status", async () => {
    const fetchFn = vi.fn<FetchFn>(async () => reply(429));
    expect(await run(fetchFn)).toEqual({ ok: false, reason: "rate-limited" });
    expect(fetchFn).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalled();
    expect(await loadRiseupState(db)).toBeUndefined();
  });

  it("fails quietly on other errors", async () => {
    expect(await run(async () => reply(500))).toEqual({ ok: false, reason: "error" });
    expect(await run(async () => new Response("<html>", { status: 200 }))).toEqual({ ok: false, reason: "error" });
    expect(await run(async () => reply(200, { nope: 1 }))).toEqual({ ok: false, reason: "error" });
    expect(await run(async () => new Response("null", { status: 200 }))).toEqual({ ok: false, reason: "error" });
    expect(
      await run(async () => {
        throw new TypeError("boom secret-token");
      }),
    ).toEqual({ ok: false, reason: "error" });
    expect(await run(async () => Promise.reject("odd"))).toEqual({ ok: false, reason: "error" });
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret-token");
  });

  it("reads a saved state back, treating odd values as ok", async () => {
    await db.repo("settings").set("riseup", { status: "weird" });
    expect(await loadRiseupState(db)).toEqual({ status: "ok", lastSyncAt: "", lastOkAt: "" });
  });

  it("keeps the last good time when a later try expires, and reads old docs", async () => {
    await run(async () => reply(200, { transactions: [] }));
    const later = new Date(NOW.getTime() + 3600_000);
    await syncRiseup(db, { month: "2026-12", token: "secret-token", fetchFn: async () => reply(401), now: later });
    expect(await loadRiseupState(db)).toEqual({ status: "expired", lastSyncAt: later.toISOString(), lastOkAt: NOW.toISOString() });
    await db.repo("settings").set("riseup", { status: "ok", lastSyncAt: "2026-12-01T00:00:00Z" });
    expect((await loadRiseupState(db))?.lastOkAt).toBe("2026-12-01T00:00:00Z");
    await db.repo("settings").set("riseup", { status: "expired", lastSyncAt: "2026-12-01T00:00:00Z" });
    expect((await loadRiseupState(db))?.lastOkAt).toBe("");
  });
});
