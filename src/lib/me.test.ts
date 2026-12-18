import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { avatarUrl, initialOf, loadMeView, myConnections } from "./me";
import { TOKENS } from "./mcp-oauth";
import { buildConnections } from "./sync-history";
import type { SyncRun } from "./sync-log";

const NOW = new Date("2026-12-04T19:40:00Z");
const ME = "edo@x.com";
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
  owner: ME,
  ...over,
});
const lines = (runs: SyncRun[]) => buildConnections(runs, NOW);
const rows = (over: Partial<Parameters<typeof myConnections>[0]>) =>
  myConnections({ lines: [], email: ME, riseupOn: true, riseupOwner: ME, gmail: "none", now: NOW, ...over }).map((r) => [r.key, r.title, r.text, r.href, r.failed]);

describe("avatarUrl", () => {
  it("keeps an https Google account photo", () => {
    expect(avatarUrl("https://lh3.googleusercontent.com/a/abc=s96-c")).toBe("https://lh3.googleusercontent.com/a/abc=s96-c");
  });
  it.each([
    [undefined],
    [null],
    [""],
    ["not a url"],
    ["http://lh3.googleusercontent.com/a/abc"],
    ["https://evil.example.com/a.png"],
    ["https://googleusercontent.com.evil.com/a.png"],
    ["javascript:alert(1)"],
  ])("refuses %s", (image) => {
    expect(avatarUrl(image)).toBe("");
  });
});

describe("initialOf", () => {
  it("the first letter, capital in Latin", () => {
    expect(initialOf("עדו")).toBe("ע");
    expect(initialOf("  dafna")).toBe("D");
    expect(initialOf("")).toBe("");
  });
});

describe("myConnections", () => {
  it("nothing ran yet: my RiseUp (I own the token) and my Gmail", () => {
    expect(rows({})).toEqual([
      ["riseup", "רייזאפ", "עוד לא עודכן", "/settings/riseup", false],
      ["gmail", "מייל", "לא מחובר", "/settings/gmail", false],
    ]);
  });
  it("RiseUp is not mine when the house's token is the other person's, or RiseUp is off", () => {
    expect(rows({ riseupOwner: "dafna@x.com" }).map((r) => r[0])).toEqual(["gmail"]);
    expect(rows({ riseupOn: false }).map((r) => r[0])).toEqual(["gmail"]);
  });
  it("the newest RiseUp run, whoever it ran for, and a failing one says since when", () => {
    const l = lines([
      run({ owner: "dafna@x.com", account: "דפנה", finishedAt: "2026-12-04T10:00:00Z" }),
      run({ result: "expired", finishedAt: "2026-12-04T11:34:00Z" }),
    ]);
    expect(rows({ lines: l, riseupOwner: "Edo@x.com" })[0]).toEqual(["riseup", "רייזאפ", "צריך טוקן חדש מאז 13:34", "/settings/riseup", true]);
  });
  it("my Gmail run, never the other person's", () => {
    const l = lines([run({ source: "gmail", owner: "dafna@x.com", account: "דפנה", result: "expired" }), run({ source: "gmail" })]);
    expect(rows({ lines: l, riseupOn: false })).toEqual([["gmail", "מייל", "עודכן לפני 20 דק׳", "/settings/gmail", false]]);
    const theirs = lines([run({ source: "gmail", owner: "dafna@x.com", account: "דפנה" })]);
    expect(rows({ lines: theirs, riseupOn: false, gmail: "connected" })).toEqual([["gmail", "מייל", "מחובר · עוד לא עודכן", "/settings/gmail", false]]);
  });
  it.each([
    ["connected", "מחובר · עוד לא עודכן"],
    ["reauth", "צריך לחבר מחדש"],
    ["none", "לא מחובר"],
  ] as const)("Gmail with no run: %s", (gmail, text) => {
    expect(rows({ riseupOn: false, gmail })).toEqual([["gmail", "מייל", text, "/settings/gmail", false]]);
  });
});

describe("loadMeView", () => {
  it("my name, connections and hidden home buttons", async () => {
    const db = createMemoryDb();
    await db.repo("users").set(ME, { name: "Edo Uk", displayName: "עדו", homeHidden: ["receipt", "zzz"], theme: "dark" } as never);
    await db.repo("gmail-accounts").set(ME, { id: ME, token: "t", gmail: "e@gmail.com", status: "ok", seen: [], connectedAt: "2026-12-04T10:00:00Z" } as never);
    await db.repo(TOKENS).set("r", { kind: "refresh", clientId: "c", email: ME, createdAt: "2026-12-04T10:00:00Z", expiresAt: "2027-01-01T00:00:00Z" } as never);
    const view = await loadMeView(db, ME, "Edo Uk", true, NOW);
    expect(view.name).toBe("עדו");
    expect(view.claude).toBe(true);
    expect(view.hidden).toEqual(["receipt"]);
    expect(view.theme).toBe("dark");
    expect(view.connections.map((r) => [r.title, r.text])).toEqual([
      ["רייזאפ", "עוד לא עודכן"],
      ["מייל", "מחובר · עוד לא עודכן"],
    ]);
  });
  it("a new person: the Google name, no RiseUp when it is off", async () => {
    const view = await loadMeView(createMemoryDb(), "new@x.com", "Dafna K", false);
    expect(view.name).toBe("Dafna");
    expect(view.hidden).toEqual([]);
    expect(view.theme).toBe("system");
    expect(view.claude).toBe(false);
    expect(view.connections.map((r) => r.title)).toEqual(["מייל"]);
  });
  it("without a session name, the stored Google name", async () => {
    const db = createMemoryDb();
    await db.repo("users").set(ME, { name: "Edo Uk" } as never);
    expect((await loadMeView(db, ME, null, false, NOW)).name).toBe("Edo");
  });
});
