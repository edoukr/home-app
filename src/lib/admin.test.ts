import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { adminAccess, failingBadge, isAdmin, loadAdminBadge } from "./admin";
import { pendingLine } from "./manage";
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

describe("adminAccess", () => {
  it("signed out goes to login, a non-admin home, an admin through", () => {
    expect(adminAccess(null, "a@x.com")).toBe("login");
    expect(adminAccess("b@x.com", "a@x.com")).toBe("home");
    expect(adminAccess("A@x.com", "a@x.com")).toBe("ok");
    expect(adminAccess("b@x.com", undefined)).toBe("ok");
  });
});

describe("badge text", () => {
  it("pending count is worded like the ניהול row", async () => {
    const db = createMemoryDb();
    for (const id of ["a", "b"]) await db.repo("bank-transactions").set(id, { status: "pending", date: "2026-12-01" } as never);
    const [badge] = await loadAdminBadge(db, "", NOW);
    expect(badge.text).toBe(pendingLine(2));
  });
  it("failing connections open the screen that fixes them", () => {
    expect(failingBadge(line({ result: "expired" }))).toEqual({ text: "חיבור רייזאפ פג", href: "/settings/riseup" });
    expect(failingBadge(line({ result: "rate-limited" }))).toEqual({ text: "עדכון רייזאפ נכשל", href: "/settings/riseup" });
    const mine = (result: SyncRun["result"]) => failingBadge(line({ source: "gmail", account: "עדו", result }), "עדו");
    expect(mine("expired")).toEqual({ text: "חיבור המייל פג", href: "/settings/gmail" });
    expect(mine("rate-limited")).toEqual({ text: "עדכון המייל נכשל", href: "/settings/syncs" });
  });
  it("another person's mail is named and never opens my Gmail page", () => {
    const theirs = (result: SyncRun["result"]) => failingBadge(line({ source: "gmail", account: "דפנה", result }), "עדו");
    expect(theirs("expired")).toEqual({ text: "המייל של דפנה מנותק", href: "/settings" });
    expect(theirs("rate-limited")).toEqual({ text: "עדכון המייל של דפנה נכשל", href: "/settings" });
  });
});

describe("loadAdminBadge", () => {
  it("empty when all is fine", async () => {
    expect(await loadAdminBadge(createMemoryDb(), "עדו", NOW)).toEqual([]);
  });
  it("the same text twice shows once", async () => {
    const db = createMemoryDb();
    const runs = db.repo<SyncRun>("sync-runs");
    await runs.set("a", run({ id: "a", account: "עדו", result: "expired" }));
    await runs.set("b", run({ id: "b", account: "דפנה", result: "expired" }));
    expect(await loadAdminBadge(db, "עדו", NOW)).toHaveLength(1);
  });
  it("connection first, then pending, at most two", async () => {
    const db = createMemoryDb();
    const runs = db.repo<SyncRun>("sync-runs");
    await runs.set("a", run({ id: "a", result: "expired" }));
    await runs.set("b", run({ id: "b", source: "gmail", account: "דפנה", result: "expired" }));
    await db.repo("bank-transactions").set("t1", { status: "pending", date: "2026-12-01" });
    const badge = await loadAdminBadge(db, "עדו", NOW);
    expect(badge.map((b) => b.text).sort()).toEqual(["המייל של דפנה מנותק", "חיבור רייזאפ פג"]);
  });
  it("pending only, opens the inbox", async () => {
    const db = createMemoryDb();
    await db.repo("bank-transactions").set("t1", { status: "pending", date: "2026-12-01" });
    expect(await loadAdminBadge(db, "", NOW)).toEqual([{ text: "תנועה אחת מהבנק לאישור", href: "/expenses/inbox?from=%2F" }]);
  });
});
