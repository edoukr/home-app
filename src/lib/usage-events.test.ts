import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import {
  MAX_BATCH,
  MAX_TAP_NAME,
  MAX_USAGE_PATH,
  USAGE_COLLECTION,
  USAGE_KEEP_DAYS,
  USAGE_PRUNE_BATCH,
  buildUsage,
  cleanTapName,
  cleanUsagePath,
  isUsageBody,
  loadUsageSummary,
  parseBatch,
  parseEvent,
  recordUsage,
  type UsageBatch,
  type UsageEvent,
} from "./usage-events";
import { createLimiter, ingest } from "./web-metrics";

const NOW = new Date("2026-12-04T12:30:00Z");
const MS = NOW.getTime();

describe("cleaning", () => {
  it("keeps only day and period from the query, folds ids, drops hash", () => {
    expect(cleanUsagePath("/expenses?day=2026-12-01&q=secret&period=7d#x")).toBe("/expenses?day=2026-12-01&period=7d");
    expect(cleanUsagePath("/meals/123456/edit?q=1")).toBe("/meals/:id/edit");
    expect(cleanUsagePath("/a?day=" + "x".repeat(30))).toBe("/a");
    expect(cleanUsagePath("/a?day=")).toBe("/a");
    expect(cleanUsagePath("/" + "a".repeat(300))).toHaveLength(MAX_USAGE_PATH);
  });
  it("rejects what is not a path", () => {
    expect(cleanUsagePath(5)).toBe("");
    expect(cleanUsagePath("http://x")).toBe("");
  });
  it("cleans tap names", () => {
    expect(cleanTapName("  שמירה \n  עכשיו ")).toBe("שמירה עכשיו");
    expect(cleanTapName("x".repeat(100))).toHaveLength(MAX_TAP_NAME);
    expect(cleanTapName(null)).toBe("");
  });
});

describe("parseEvent", () => {
  it("accepts the three kinds and drops extras", () => {
    expect(parseEvent({ t: "view", path: "/a?q=1", from: "/b", at: MS - 5, extra: 1 }, MS)).toEqual({ t: "view", path: "/a", from: "/b", at: MS - 5 });
    expect(parseEvent({ t: "view", path: "/a" }, MS)).toEqual({ t: "view", path: "/a", from: "", at: MS });
    expect(parseEvent({ t: "tap", name: "שמירה", href: "/x?y=1", value: "secret" }, MS)).toEqual({ t: "tap", name: "שמירה", href: "/x", at: MS });
    expect(parseEvent({ t: "tap", name: "ok", href: 4 }, MS)).toMatchObject({ href: "" });
    expect(parseEvent({ t: "back", from: "/a", to: "/b", after: 1234.4, at: MS + 1 }, MS)).toEqual({ t: "back", from: "/a", to: "/b", after: 1234, at: MS + 1 });
  });
  it("uses server time for a far device clock and 0 for a bad duration", () => {
    expect(parseEvent({ t: "back", from: "/a", to: "/b", after: -1, at: MS - 2 * 86_400_000 }, MS)).toMatchObject({ after: 0, at: MS });
    expect(parseEvent({ t: "back", from: "/a", to: "/b", after: "x" }, MS)).toMatchObject({ after: 0 });
  });
  it("rejects bad events", () => {
    for (const bad of [null, "x", {}, { t: "nope" }, { t: "view", path: "x" }, { t: "tap", name: "  " }, { t: "back", from: "/a" }, { t: "back", from: "/a", to: "x" }]) {
      expect(parseEvent(bad, MS)).toBeUndefined();
    }
  });
});

describe("parseBatch", () => {
  it("recognises a usage body", () => {
    expect(isUsageBody({ events: [] })).toBe(true);
    expect(isUsageBody({ type: "LCP" })).toBe(false);
    expect(isUsageBody(null)).toBe(false);
  });
  it("keeps valid events, at most MAX_BATCH", () => {
    const many = Array.from({ length: MAX_BATCH + 5 }, () => ({ t: "tap", name: "a" }));
    expect(parseBatch({ events: many }, MS)).toHaveLength(MAX_BATCH);
    expect(parseBatch({ events: [{ t: "tap", name: "a" }, { t: "x" }] }, MS)).toHaveLength(1);
  });
  it("is undefined with nothing valid", () => {
    expect(parseBatch({ events: [{ t: "x" }] }, MS)).toBeUndefined();
    expect(parseBatch({ events: "no" }, MS)).toBeUndefined();
    expect(parseBatch({ type: "LCP" }, MS)).toBeUndefined();
  });
});

const view = (path: string, from = "", at = MS): UsageEvent => ({ t: "view", path, from, at });
const tap = (at = MS): UsageEvent => ({ t: "tap", name: "x", href: "", at });
const back = (from: string, after: number, at = MS): UsageEvent => ({ t: "back", from, to: "/", after, at });
const batch = (user: string, events: UsageEvent[], id = user): UsageBatch => ({ id, user, at: NOW.toISOString(), events });

describe("recordUsage", () => {
  it("stores a batch and prunes old ones", async () => {
    const db = createMemoryDb();
    const repo = db.repo<UsageBatch>(USAGE_COLLECTION);
    const old = new Date(MS - (USAGE_KEEP_DAYS + 1) * 86_400_000).toISOString();
    for (let i = 0; i < USAGE_PRUNE_BATCH + 3; i++) await repo.create({ user: "u", at: old, events: [] });
    await recordUsage(db, [tap()], "עדו", NOW);
    const left = await repo.list();
    expect(left).toHaveLength(4);
    expect(left.some((b) => b.user === "עדו")).toBe(true);
  });
  it("never throws", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = { repo: () => { throw new Error("boom"); } } as unknown as Db;
    await expect(recordUsage(broken, [tap()], "u", NOW)).resolves.toBeUndefined();
    const odd = { repo: () => { throw "x"; } } as unknown as Db;
    await expect(recordUsage(odd, [tap()], "u", NOW)).resolves.toBeUndefined();
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});

describe("buildUsage", () => {
  it("counts per person, top pages, flows and quick backs", () => {
    const s = buildUsage(
      [
        batch("עדו", [view("/a"), view("/b", "/a"), view("/b", "/a"), tap(), tap(), back("/b", 1000), back("/b", 4000), back("/c", 9000)], "1"),
        batch("דנה", [view("/z"), back("/q", 2000)], "2"),
        batch("עדו", [view("/a", "/b")], "3"),
        batch("ישן", [view("/old", "", MS - 2 * 86_400_000)], "4"),
      ],
      "24h",
      NOW,
    );
    expect(s.people.map((p) => p.user)).toEqual(["עדו", "דנה"]);
    const ido = s.people[0];
    expect(ido).toMatchObject({ views: 4, taps: 2, backs: 3 });
    expect(ido.topPages).toEqual([{ page: "/a", count: 2 }, { page: "/b", count: 2 }]);
    expect(ido.flows).toEqual([{ from: "/a", to: "/b", count: 2 }, { from: "/b", to: "/a", count: 1 }]);
    expect(s.quickBacks).toEqual([{ page: "/b", count: 2 }, { page: "/q", count: 1 }]);
  });
  it("orders people with the same views by name and limits lists", () => {
    const events = Array.from({ length: 12 }, (_, i) => view(`/p${String(i).padStart(2, "0")}`, "/start"));
    const s = buildUsage([batch("b", events, "1"), batch("a", [view("/x")], "2"), batch("c", [view("/y")], "3")], "7d", NOW);
    expect(s.people.map((p) => p.user)).toEqual(["b", "a", "c"]);
    expect(s.people[0].topPages).toHaveLength(5);
    expect(s.people[0].flows).toHaveLength(10);
  });
  it("is empty without events", () => {
    expect(buildUsage([], "24h", NOW)).toEqual({ people: [], quickBacks: [] });
  });
});

describe("loadUsageSummary", () => {
  it("reads the period only", async () => {
    const db = createMemoryDb();
    const repo = db.repo<UsageBatch>(USAGE_COLLECTION);
    await repo.create({ user: "עדו", at: NOW.toISOString(), events: [view("/a")] });
    await repo.create({ user: "ישן", at: new Date(MS - 3 * 86_400_000).toISOString(), events: [view("/b")] });
    const s = await loadUsageSummary(db, "24h", NOW);
    expect(s.people.map((p) => p.user)).toEqual(["עדו"]);
    expect((await loadUsageSummary(db, "30d", NOW)).people).toHaveLength(2);
    expect(await loadUsageSummary(createMemoryDb(), "24h")).toEqual({ people: [], quickBacks: [] });
  });
});

describe("ingest of usage batches", () => {
  it("stores a batch under the person's label", async () => {
    const db = createMemoryDb();
    const status = await ingest(db, "ido@example.com", JSON.stringify({ events: [{ t: "view", path: "/a" }] }), createLimiter(100), NOW);
    expect(status).toBe(204);
    const [stored] = await db.repo<UsageBatch>(USAGE_COLLECTION).list();
    expect(stored.user).toBe("ido");
    expect(stored.events).toHaveLength(1);
  });
  it("answers 400 for a batch with nothing valid", async () => {
    const db = createMemoryDb();
    expect(await ingest(db, "a@b.c", JSON.stringify({ events: [] }), createLimiter(100), NOW)).toBe(400);
  });
});
