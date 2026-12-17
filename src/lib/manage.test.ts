import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { itemsText, peopleFrom, fetchManageData, attentionLine, budgetText, warnText, connectionRows, loadManageView, pendingLine, MAX_ATTENTION } from "./manage";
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
const lines = (runs: SyncRun[]) => buildConnections(runs, NOW);

describe("attentionLine", () => {
  it("nothing for a working connection", () => {
    expect(attentionLine(lines([run({})])[0], "עדו", NOW)).toBeUndefined();
  });
  it("RiseUp token", () => {
    const [c] = lines([run({ result: "expired" })]);
    expect(attentionLine(c, "עדו", NOW)).toMatchObject({ title: "רייזאפ", text: "צריך טוקן חדש", href: "/settings/riseup", failed: true });
  });
  it("my Gmail links to the connect page, someone else's does not", () => {
    const [c] = lines([run({ source: "gmail", account: "דפנה", result: "expired", finishedAt: "2026-12-04T11:34:00Z" })]);
    expect(attentionLine(c, "דפנה", NOW)).toMatchObject({ title: "המייל של דפנה", text: "מנותק מאז 13:34", href: "/settings/gmail" });
    expect(attentionLine(c, "עדו", NOW)).toMatchObject({ text: "מנותק מאז 13:34 · רק דפנה יכול לחבר", href: "" });
  });
  it("other failures link to the history", () => {
    const [c] = lines([run({ result: "error" })]);
    expect(attentionLine(c, "עדו", NOW)).toMatchObject({ title: "רייזאפ · עדו", text: "תקלה מאז 21:20", href: "/settings/syncs" });
  });
});

describe("connectionRows", () => {
  it("fresh and failing", () => {
    const rows = connectionRows(
      lines([run({}), run({ source: "gmail", account: "דפנה", result: "expired", finishedAt: "2026-12-04T11:34:00Z" })]),
      "דפנה",
      true,
      NOW,
    );
    expect(rows.map((r) => [r.title, r.text, r.href, r.failed])).toEqual([
      ["מייל · דפנה", "מנותק מאז 13:34", "/settings/gmail", true],
      ["רייזאפ · עדו", "עודכן לפני 20 דק׳", "/settings/riseup", false],
    ]);
  });
  it("another person's mail row has no link", () => {
    const rows = connectionRows(
      lines([run({ source: "gmail", account: "דפנה", result: "expired", finishedAt: "2026-12-04T11:34:00Z" })]),
      "עדו",
      false,
      NOW,
    );
    expect(rows.map((r) => [r.title, r.href])).toEqual([["מייל · דפנה", ""]]);
  });
  it("shows RiseUp (when set up) and Gmail even if they never ran", () => {
    expect(connectionRows([], "עדו", true, NOW).map((r) => [r.title, r.text])).toEqual([
      ["רייזאפ", "עוד לא עודכן"],
      ["מייל", "לא מחובר"],
    ]);
    expect(connectionRows([], "עדו", false, NOW).map((r) => r.title)).toEqual(["מייל"]);
  });
});

describe("connectionRows without a Gmail run", () => {
  it.each([
    ["connected", "מייל · עדו", "מחובר · עוד לא עודכן"],
    ["reauth", "מייל", "צריך לחבר מחדש"],
    ["none", "מייל", "לא מחובר"],
  ] as const)("%s", (state, title, text) => {
    expect(connectionRows([], "עדו", false, NOW, state).map((r) => [r.title, r.text, r.href, r.failed])).toEqual([
      [title, text, "/settings/gmail", false],
    ]);
  });
});

describe("loadManageView", () => {
  it("a connected Gmail with no run yet is not shown as disconnected", async () => {
    const db = createMemoryDb();
    await db.repo("gmail-accounts").set("edo@x.com", { id: "edo@x.com", token: "t", gmail: "e@gmail.com", status: "ok", seen: [], connectedAt: "2026-12-04T10:00:00Z" } as never);
    const view = await loadManageView(db, "עדו", false, NOW, "Edo@x.com");
    expect(view.connections.map((r) => [r.title, r.text])).toEqual([["מייל · עדו", "מחובר · עוד לא עודכן"]]);
  });
  it("empty house: no attention, a way into every part", async () => {
    const view = await loadManageView(createMemoryDb(), "עדו", false, NOW);
    expect(view.attention).toEqual([]);
    expect(view.connections.map((r) => r.title)).toEqual(["מייל"]);
    expect(view.home.map((r) => [r.title, r.text, r.href])).toEqual([
      ["מקומות קנייה", "0", "/settings/stores?from=%2Fsettings"],
      ["תקציב חודשי", "לא הוגדר", "/expenses/budgets?from=%2Fsettings"],
      ["רשימת קניות", "מזהירה 3 ימים לפני", "/settings/shopping"],
      ["פריטים במלאי", "0 פריטים", "/settings/learned"],
    ]);
    expect(view.logs.map((r) => [r.title, r.href])).toEqual([
      ["פעולות", "/settings/audit"],
      ["היסטוריית עדכונים", "/settings/syncs"],
      ["ניטור", "/settings/monitoring"],
    ]);
  });
  it("shows the saved budget and warning days", async () => {
    const db = createMemoryDb();
    await db.repo("settings").set("household", { soonDays: 1, windowDays: 60 } as never);
    await db.repo("budgets").set("household", { מכולת: 500000, בית: 300000 } as never);
    const view = await loadManageView(db, "עדו", false, NOW);
    expect(view.home.map((r) => r.text).slice(1, 3)).toEqual(["₪8,000", "מזהירה יום אחד לפני"]);
  });
  it("budgetText and warnText", () => {
    expect(budgetText(0)).toBe("לא הוגדר");
    expect(budgetText(380000)).toBe("₪3,800");
    expect(warnText(1)).toBe("מזהירה יום אחד לפני");
    expect(warnText(5)).toBe("מזהירה 5 ימים לפני");
  });
  it("needs attention: bank items first, then broken connections, at most three", async () => {
    const db = createMemoryDb();
    for (const id of ["a", "b"]) {
      await db.repo("bank-transactions").set(id, { status: "pending", date: "2026-12-01" } as never);
    }
    await db.repo("stores").set("s1", { name: "x" } as never);
    const runs = db.repo<SyncRun>("sync-runs");
    for (const [source, account] of [["riseup", "עדו"], ["gmail", "דפנה"], ["gmail", "עדו"]] as const) {
      await runs.create({ ...run({ source, account, result: "expired" }), id: undefined } as never);
    }
    const view = await loadManageView(db, "עדו", true, NOW);
    expect(view.attention).toHaveLength(MAX_ATTENTION);
    expect(view.attention[0]).toMatchObject({ title: "2 תנועות מהבנק לאישור", href: "/expenses/inbox?from=%2Fsettings" });
    expect(view.home[0].text).toBe("1");
  });
  it("a working connection is a row but not an attention line", async () => {
    const db = createMemoryDb();
    await db.repo<SyncRun>("sync-runs").create({ ...run({}), id: undefined } as never);
    const view = await loadManageView(db, "עדו", true, NOW);
    expect(view.attention).toEqual([]);
    expect(view.connections[0]).toMatchObject({ title: "רייזאפ · עדו", text: "עודכן לפני 20 דק׳" });
  });
  it("the pantry row is the item count, with no use history read", async () => {
    const db = createMemoryDb();
    await db.repo("inventory").set("i1", { name: "חלב" } as never);
    await db.repo("inventory").set("i2", { name: "ביצים" } as never);
    expect((await fetchManageData(db)).itemCount).toBe(2);
    const view = await loadManageView(db, "עדו", false, NOW);
    expect(view.home[3].text).toBe("2 פריטים");
  });
  it("itemsText", () => {
    expect(itemsText(0)).toBe("0 פריטים");
    expect(itemsText(1)).toBe("פריט אחד");
    expect(itemsText(14)).toBe("14 פריטים");
  });
  it("peopleFrom: me, sorted people and my hidden buttons from one list", () => {
    const users = [
      { id: "b@x.com", name: "Bob Z" },
      { id: "a@x.com", name: "Ann Y", displayName: "אנה", homeHidden: ["receipt", "zzz", "expense"] },
    ];
    expect(peopleFrom(users, "a@x.com")).toEqual({
      me: "אנה",
      people: [{ email: "a@x.com", name: "אנה" }, { email: "b@x.com", name: "Bob" }],
      hidden: ["expense", "receipt"],
    });
    expect(peopleFrom([], "new@x.com")).toEqual({ me: "new", people: [], hidden: [] });
  });
  it("pendingLine", () => {
    expect(pendingLine(1)).toBe("תנועה אחת מהבנק לאישור");
    expect(pendingLine(3)).toBe("3 תנועות מהבנק לאישור");
  });
});
