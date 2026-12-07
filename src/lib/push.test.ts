import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  DEFAULT_PREFS,
  MAX_SUBS_PER_PERSON,
  PUSH_LABELS,
  PUSH_TYPES,
  SENT_KEEP_DAYS,
  dropSubscription,
  isPushType,
  isQuietHour,
  jerusalemClock,
  listAllSubs,
  listSubs,
  loadPrefs,
  loadSent,
  markSent,
  parseSubscription,
  removeSubscription,
  savePref,
  saveSubscription,
  subId,
} from "./push";

const NOW = new Date("2026-12-02T10:00:00Z");
const good = { endpoint: "https://push.example.com/abc", keys: { p256dh: "P", auth: "A" } };
let db: ReturnType<typeof createMemoryDb>;
beforeEach(() => {
  db = createMemoryDb();
});

describe("types", () => {
  it("has a Hebrew label for each type", () => {
    for (const t of PUSH_TYPES) expect(PUSH_LABELS[t].title).toBeTruthy();
  });
  it.each([
    ["low", true],
    ["bank", true],
    ["connection", true],
    ["chore", true],
    ["bill", true],
    ["weekly", false],
    ["", false],
    [undefined, false],
  ])("isPushType(%s) is %s", (value, expected) => {
    expect(isPushType(value)).toBe(expected);
  });
});

describe("parseSubscription", () => {
  it("accepts a browser subscription", () => {
    expect(parseSubscription(good)).toEqual({ endpoint: "https://push.example.com/abc", p256dh: "P", auth: "A" });
  });
  it("trims spaces", () => {
    expect(parseSubscription({ endpoint: " https://x.com/a ", keys: { p256dh: " P ", auth: " A " } })).toEqual({
      endpoint: "https://x.com/a",
      p256dh: "P",
      auth: "A",
    });
  });
  it.each([
    ["nothing", undefined],
    ["null", null],
    ["a string", "https://x.com"],
    ["no endpoint", { keys: good.keys }],
    ["no keys", { endpoint: good.endpoint }],
    ["no auth", { endpoint: good.endpoint, keys: { p256dh: "P" } }],
    ["no p256dh", { endpoint: good.endpoint, keys: { auth: "A" } }],
    ["numbers", { endpoint: 5, keys: { p256dh: 1, auth: 2 } }],
    ["http", { endpoint: "http://x.com/a", keys: good.keys }],
    ["not a url", { endpoint: "nope", keys: good.keys }],
    ["too long", { endpoint: `https://x.com/${"a".repeat(700)}`, keys: good.keys }],
  ])("rejects %s", (_name, raw) => {
    expect(parseSubscription(raw)).toBeUndefined();
  });
});

describe("subscriptions", () => {
  it("saves one phone for a person and lists it", async () => {
    expect(await saveSubscription(db, "a@x.com", good, NOW)).toEqual({ ok: true });
    const [sub] = await listSubs(db, "a@x.com");
    expect(sub).toMatchObject({ email: "a@x.com", endpoint: good.endpoint, p256dh: "P", auth: "A", createdAt: NOW.toISOString() });
    expect(sub.id).toBe(subId(good.endpoint));
    expect(await listSubs(db, "b@x.com")).toEqual([]);
  });
  it("saving twice keeps one document", async () => {
    await saveSubscription(db, "a@x.com", good, NOW);
    await saveSubscription(db, "a@x.com", good, NOW);
    expect(await listSubs(db, "a@x.com")).toHaveLength(1);
  });
  it("a phone that moves to another person moves with it", async () => {
    await saveSubscription(db, "a@x.com", good, NOW);
    await saveSubscription(db, "b@x.com", good, NOW);
    expect(await listSubs(db, "a@x.com")).toEqual([]);
    expect(await listSubs(db, "b@x.com")).toHaveLength(1);
  });
  it("refuses a bad subscription", async () => {
    const result = await saveSubscription(db, "a@x.com", { endpoint: "x" }, NOW);
    expect(result.ok).toBe(false);
    expect(await listSubs(db, "a@x.com")).toEqual([]);
  });
  it("caps the phones per person", async () => {
    for (let i = 0; i < MAX_SUBS_PER_PERSON; i++) {
      await saveSubscription(db, "a@x.com", { ...good, endpoint: `https://x.com/${i}` }, NOW);
    }
    const extra = await saveSubscription(db, "a@x.com", { ...good, endpoint: "https://x.com/extra" }, NOW);
    expect(extra.ok).toBe(false);
    // An existing phone can still refresh.
    expect(await saveSubscription(db, "a@x.com", { ...good, endpoint: "https://x.com/0" }, NOW)).toEqual({ ok: true });
  });
  it("only the owner removes a phone", async () => {
    await saveSubscription(db, "a@x.com", good, NOW);
    await removeSubscription(db, "b@x.com", good.endpoint);
    expect(await listSubs(db, "a@x.com")).toHaveLength(1);
    await removeSubscription(db, "a@x.com", ` ${good.endpoint} `);
    expect(await listSubs(db, "a@x.com")).toEqual([]);
  });
  it("removing an unknown phone does nothing", async () => {
    await removeSubscription(db, "a@x.com", "https://nobody.example.com");
    expect(await listAllSubs(db)).toEqual(new Map());
  });
  it("lists every phone by person", async () => {
    await saveSubscription(db, "a@x.com", good, NOW);
    await saveSubscription(db, "a@x.com", { ...good, endpoint: "https://x.com/2" }, NOW);
    await saveSubscription(db, "b@x.com", { ...good, endpoint: "https://x.com/3" }, NOW);
    const all = await listAllSubs(db);
    expect(all.get("a@x.com")).toHaveLength(2);
    expect(all.get("b@x.com")).toHaveLength(1);
  });
  it("drops a gone phone", async () => {
    await saveSubscription(db, "a@x.com", good, NOW);
    await dropSubscription(db, subId(good.endpoint));
    expect(await listSubs(db, "a@x.com")).toEqual([]);
  });
});

describe("prefs", () => {
  it("everything is on by default", async () => {
    expect(await loadPrefs(db, "a@x.com")).toEqual(DEFAULT_PREFS);
  });
  it("turns one type off and on, for that person only", async () => {
    expect(await savePref(db, "a@x.com", "bank", false)).toBe(true);
    expect(await savePref(db, "a@x.com", "chore", false)).toBe(true);
    expect(await loadPrefs(db, "a@x.com")).toEqual({ low: true, bank: false, connection: true, chore: false, bill: true });
    expect(await loadPrefs(db, "b@x.com")).toEqual(DEFAULT_PREFS);
    await savePref(db, "a@x.com", "bank", true);
    expect((await loadPrefs(db, "a@x.com")).bank).toBe(true);
  });
  it("ignores an unknown type", async () => {
    expect(await savePref(db, "a@x.com", "weekly", false)).toBe(false);
    expect(await loadPrefs(db, "a@x.com")).toEqual(DEFAULT_PREFS);
  });
});

describe("Jerusalem clock", () => {
  it.each([
    ["2026-12-02T10:00:00Z", 12, "2026-12-02"],
    ["2026-12-02T21:30:00Z", 23, "2026-12-02"],
    ["2026-12-02T22:30:00Z", 0, "2026-12-03"],
    ["2026-07-01T20:59:00Z", 23, "2026-07-01"],
  ])("%s", (iso, hour, day) => {
    expect(jerusalemClock(new Date(iso))).toEqual({ hour, day });
  });
  it.each([
    ["2026-12-02T05:59:00Z", true],
    ["2026-12-02T06:00:00Z", false],
    ["2026-12-02T10:00:00Z", false],
    ["2026-12-02T19:59:00Z", false],
    ["2026-12-02T20:00:00Z", true],
    ["2026-12-02T23:00:00Z", true],
    ["2026-07-01T18:59:00Z", false],
    ["2026-07-01T19:00:00Z", true],
  ])("quiet hours at %s: %s", (iso, quiet) => {
    expect(isQuietHour(new Date(iso))).toBe(quiet);
  });
});

describe("sent memory", () => {
  it("remembers keys per person", async () => {
    await markSent(db, "a@x.com", ["low:1", "bank-day:2026-12-02"], NOW);
    await markSent(db, "b@x.com", ["low:2"], NOW);
    expect(await loadSent(db, "a@x.com", NOW)).toEqual(new Set(["low:1", "bank-day:2026-12-02"]));
    expect(await loadSent(db, "b@x.com", NOW)).toEqual(new Set(["low:2"]));
  });
  it("forgets after a month", async () => {
    await markSent(db, "a@x.com", ["low:1"], NOW);
    const later = new Date(NOW.getTime() + (SENT_KEEP_DAYS + 1) * 86_400_000);
    expect(await loadSent(db, "a@x.com", later)).toEqual(new Set());
  });
});
