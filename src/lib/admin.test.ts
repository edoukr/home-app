import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { failingBadge, isAdmin, loadAdminBadge, pendingBadge } from "./admin";
import { buildConnections } from "./sync-history";
import type { SyncRun } from "./sync-log";

const NOW = new Date("2026-12-04T19:40:00Z");
const run = (over: Partial<SyncRun>): SyncRun => ({
  id: String(Math.random()),
  source: "riseup",
  startedAt: "2026-12-04T19:20:00Z",
  finishedAt: "2026-12-04T19:20:00Z",
  result: "ok",
  counts: {},
  note: "",
  manual: false,
  account: "עדו",
  ...over,
});
const line = (over: Partial<SyncRun>) => buildConnections([run(over)], NOW)[0];

describe("isAdmin", () => {
  it("only listed emails, any case", () => {
    expect(isAdmin(" E2E@example.com ", "e2e@example.com")).toBe(true);
    expect(isAdmin("partner@example.com", "e2e@example.com")).toBe(false);
    expect(isAdmin(null, "e2e@example.com")).toBe(false);
  });
  it("everybody while the list is unset", () => {
    expect(isAdmin("partner@example.com", undefined)).toBe(true);
    expect(isAdmin("partner@example.com", " ")).toBe(true);
  });
});

describe("badge text", () => {
  it("pending count", () => {
    expect(pendingBadge(1)).toBe("הוצאה אחת לאישור");
    expect(pendingBadge(3)).toBe("3 הוצאות לאישור");
  });
  it("failing connections", () => {
    expect(failingBadge(line({ result: "expired" }))).toBe("חיבור RiseUp פג");
    expect(failingBadge(line({ result: "rate-limited" }))).toBe("עדכון RiseUp נכשל");
    expect(failingBadge(line({ source: "gmail", result: "expired" }))).toBe("חיבור המייל פג");
    expect(failingBadge(line({ source: "gmail", result: "rate-limited" }))).toBe("עדכון המייל נכשל");
  });
});

describe("loadAdminBadge", () => {
  it("empty when all is fine", async () => {
    expect(await loadAdminBadge(createMemoryDb(), NOW)).toBe("");
  });
  it("connection first, then pending, at most two", async () => {
    const db = createMemoryDb();
    const runs = db.repo<SyncRun>("sync-runs");
    await runs.set("a", run({ id: "a", result: "expired" }));
    await runs.set("b", run({ id: "b", source: "gmail", account: "דפנה", result: "expired" }));
    await db.repo("bank-transactions").set("t1", { status: "pending", date: "2026-12-01" });
    const badge = await loadAdminBadge(db, NOW);
    expect(badge.split(" · ")).toHaveLength(2);
    expect(badge).toContain("חיבור RiseUp פג");
    expect(badge).toContain("חיבור המייל פג");
  });
  it("pending only", async () => {
    const db = createMemoryDb();
    await db.repo("bank-transactions").set("t1", { status: "pending", date: "2026-12-01" });
    expect(await loadAdminBadge(db, NOW)).toBe("הוצאה אחת לאישור");
  });
});
