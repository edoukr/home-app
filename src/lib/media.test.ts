import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import {
  BRIDGE,
  BRIDGE_ID,
  MAX_LIBRARY,
  MAX_MESSAGE,
  MAX_UPDATES,
  REQUESTS,
  STATUSES,
  applyReport,
  bridgeAuthorized,
  bridgeActive,
  bridgePending,
  bridgePendingAnswer,
  bridgeReportAnswer,
  canMove,
  loadMedia,
  offlineLine,
  pageNow,
  parseReport,
  parseRequestInput,
  requestId,
  requestMedia,
  searchState,
  statusLabel,
  type BridgeDoc,
  type MediaRequest,
  type MediaStatus,
} from "./media";
import type { TmdbConfig } from "./tmdb";

// Wednesday 2026-12-02, 12:00 in Jerusalem (10:00 UTC).
const NOW = Date.UTC(2026, 11, 2, 10, 0, 0);
const MIN = 60_000;
const cfg: TmdbConfig = { token: "tok", base: "https://tmdb.test/3", imageBase: "https://img.test/w92" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

let db: Db;
beforeEach(() => {
  db = createMemoryDb();
});

function row(over: Partial<MediaRequest> = {}): Omit<MediaRequest, "id"> {
  return {
    type: "movie",
    tmdbId: 1,
    tvdbId: null,
    title: "t",
    year: 2020,
    posterPath: null,
    requestedBy: "a@b.c",
    requestedAt: NOW,
    status: "pending",
    progress: null,
    episodes: null,
    message: "",
    updatedAt: NOW,
    ...over,
  };
}

describe("canMove", () => {
  const ok: [MediaStatus, MediaStatus][] = [
    ["pending", "sent"],
    ["pending", "downloading"],
    ["pending", "ready"],
    ["pending", "failed"],
    ["sent", "downloading"],
    ["sent", "ready"],
    ["sent", "failed"],
    ["downloading", "ready"],
    ["downloading", "failed"],
    ["failed", "sent"],
    ["failed", "downloading"],
    ["failed", "ready"],
    ["downloading", "downloading"],
    ["ready", "ready"],
  ];
  const no: [MediaStatus, MediaStatus][] = [
    ["sent", "pending"],
    ["downloading", "sent"],
    ["downloading", "pending"],
    ["ready", "downloading"],
    ["ready", "failed"],
    ["ready", "pending"],
    ["failed", "pending"],
  ];
  it.each(ok)("%s -> %s is allowed", (a, b) => expect(canMove(a, b)).toBe(true));
  it.each(no)("%s -> %s is refused", (a, b) => expect(canMove(a, b)).toBe(false));
  it("every status has a rule", () => STATUSES.forEach((s) => expect(canMove(s, s)).toBe(true)));
});

describe("statusLabel", () => {
  const base = { type: "movie" as const, progress: null, episodes: null, message: "" };
  it.each([
    [{ status: "pending" }, "ממתין למחשב בבית"],
    [{ status: "sent" }, "מחפש"],
    [{ status: "downloading" }, "יורד"],
    [{ status: "downloading", progress: 45 }, "יורד · 45%"],
    [{ status: "downloading", progress: 45.6 }, "יורד · 46%"],
    [{ status: "downloading", progress: 0 }, "יורד · 0%"],
    [{ status: "ready" }, "מוכן לצפייה"],
    [{ status: "ready", episodes: 8 }, "מוכן לצפייה"],
    [{ status: "ready", type: "series" }, "מוכן לצפייה"],
    [{ status: "ready", type: "series", episodes: 0 }, "מוכן לצפייה"],
    [{ status: "ready", type: "series", episodes: 8 }, "מוכן · 8 פרקים"],
    [{ status: "ready", type: "series", episodes: 1 }, "מוכן · פרק אחד"],
    [{ status: "failed" }, "לא הצליח"],
    [{ status: "failed", message: "לא נמצא" }, "לא הצליח · לא נמצא"],
  ] as const)("%j -> %s", (over, want) => {
    expect(statusLabel({ ...base, ...over })).toBe(want);
  });
});

describe("offlineLine", () => {
  it("is silent when the bridge called in the last 15 minutes", () => {
    expect(offlineLine(NOW - 15 * MIN, NOW)).toBeNull();
    expect(offlineLine(NOW, NOW)).toBeNull();
  });
  it("says when the PC was last seen, in Jerusalem 24h time", () => {
    // 11:05 UTC = 13:05 in Jerusalem (winter, UTC+2), 55 minutes before 12:00 Jerusalem... use earlier today.
    const seen = Date.UTC(2026, 11, 2, 7, 50, 0); // 09:50 Jerusalem
    expect(offlineLine(seen, NOW)).toBe("המחשב בבית לא מחובר (נראה לאחרונה ב-09:50)");
  });
  it("uses 24h time after noon", () => {
    const now = Date.UTC(2026, 11, 2, 18, 0, 0); // 20:00
    const seen = Date.UTC(2026, 11, 2, 12, 5, 0); // 14:05
    expect(offlineLine(seen, now)).toBe("המחשב בבית לא מחובר (נראה לאחרונה ב-14:05)");
  });
  it("names the day when it was not today", () => {
    expect(offlineLine(NOW - 24 * 60 * MIN, NOW)).toBe("המחשב בבית לא מחובר (נראה לאחרונה אתמול ב-12:00)");
    expect(offlineLine(NOW - 5 * 24 * 60 * MIN, NOW)).toBe("המחשב בבית לא מחובר (נראה לאחרונה 27/11/2026 ב-12:00)");
  });
  it("is its own line when it never called", () => {
    expect(offlineLine(null, NOW)).toBe("המחשב בבית עוד לא התחבר");
  });
});

describe("bridgeAuthorized", () => {
  const env = { MEDIA_BRIDGE_TOKEN: "s3cret-token" };
  it("accepts the right token", () => expect(bridgeAuthorized("Bearer s3cret-token", env)).toBe(true));
  it("ignores spaces around the token", () => expect(bridgeAuthorized("Bearer  s3cret-token ", env)).toBe(true));
  it.each([
    [null],
    [""],
    ["s3cret-token"],
    ["Bearer "],
    ["Bearer wrong"],
    ["Bearer s3cret-toke"],
    ["Bearer s3cret-token-and-more"],
    ["Basic s3cret-token"],
    ["bearer s3cret-token"],
  ])("refuses %j", (header) => expect(bridgeAuthorized(header, env)).toBe(false));
  it.each([[{}], [{ MEDIA_BRIDGE_TOKEN: "" }], [{ MEDIA_BRIDGE_TOKEN: "  " }], [{ MEDIA_BRIDGE_TOKEN: "unset" }]])("refuses everything when the token is %j", (e) => {
    expect(bridgeAuthorized("Bearer unset", e)).toBe(false);
    expect(bridgeAuthorized("Bearer ", e)).toBe(false);
    expect(bridgeAuthorized(null, e)).toBe(false);
  });
  it("reads process.env by default", () => expect(bridgeAuthorized("Bearer x")).toBe(false));
});

describe("parseReport", () => {
  it("takes updates and a library", () => {
    const res = parseReport({
      updates: [{ id: "movie-1", status: "downloading", progress: 45, episodes: 3, message: "  hi  " }],
      library: { movieTmdbIds: [1, 2], seriesTvdbIds: [3] },
    });
    expect(res).toEqual({
      ok: true,
      report: {
        updates: [{ id: "movie-1", status: "downloading", progress: 45, episodes: 3, message: "hi" }],
        library: { movieTmdbIds: [1, 2], seriesTvdbIds: [3] },
      },
    });
  });
  it("accepts a report with only a library, or nothing (a heartbeat)", () => {
    expect(parseReport({ library: { movieTmdbIds: [], seriesTvdbIds: [] } })).toMatchObject({ ok: true, report: { updates: [] } });
    expect(parseReport({})).toEqual({ ok: true, report: { updates: [] } });
  });
  it("cuts a long message", () => {
    const res = parseReport({ updates: [{ id: "a", status: "failed", message: "x".repeat(MAX_MESSAGE + 50) }] });
    expect(res.ok && res.report.updates[0].message).toHaveLength(MAX_MESSAGE);
  });
  it("accepts 0 and 100 progress", () => {
    expect(parseReport({ updates: [{ id: "a", status: "downloading", progress: 0 }] }).ok).toBe(true);
    expect(parseReport({ updates: [{ id: "a", status: "downloading", progress: 100 }] }).ok).toBe(true);
  });
  const bad: [string, unknown][] = [
    ["null", null],
    ["a list", []],
    ["a string", "x"],
    ["updates not a list", { updates: {} }],
    ["too many updates", { updates: Array.from({ length: MAX_UPDATES + 1 }, () => ({ id: "a", status: "sent" })) }],
    ["update not an object", { updates: ["a"] }],
    ["update null", { updates: [null] }],
    ["no id", { updates: [{ status: "sent" }] }],
    ["empty id", { updates: [{ id: "", status: "sent" }] }],
    ["id a number", { updates: [{ id: 1, status: "sent" }] }],
    ["no status", { updates: [{ id: "a" }] }],
    ["status pending", { updates: [{ id: "a", status: "pending" }] }],
    ["status unknown", { updates: [{ id: "a", status: "done" }] }],
    ["status a number", { updates: [{ id: "a", status: 1 }] }],
    ["progress over 100", { updates: [{ id: "a", status: "downloading", progress: 101 }] }],
    ["progress below 0", { updates: [{ id: "a", status: "downloading", progress: -1 }] }],
    ["progress NaN", { updates: [{ id: "a", status: "downloading", progress: NaN }] }],
    ["progress text", { updates: [{ id: "a", status: "downloading", progress: "5" }] }],
    ["episodes fraction", { updates: [{ id: "a", status: "ready", episodes: 1.5 }] }],
    ["episodes negative", { updates: [{ id: "a", status: "ready", episodes: -1 }] }],
    ["episodes text", { updates: [{ id: "a", status: "ready", episodes: "8" }] }],
    ["message a number", { updates: [{ id: "a", status: "failed", message: 5 }] }],
    ["library a list", { library: [] }],
    ["library null", { library: null }],
    ["library missing a list", { library: { movieTmdbIds: [1] } }],
    ["library ids text", { library: { movieTmdbIds: ["1"], seriesTvdbIds: [] } }],
    ["library id zero", { library: { movieTmdbIds: [0], seriesTvdbIds: [] } }],
    ["library id fraction", { library: { movieTmdbIds: [], seriesTvdbIds: [1.5] } }],
    ["library too long", { library: { movieTmdbIds: Array.from({ length: MAX_LIBRARY + 1 }, (_, i) => i + 1), seriesTvdbIds: [] } }],
  ];
  it.each(bad)("refuses %s", (_name, body) => {
    const res = parseReport(body);
    expect(res.ok).toBe(false);
    expect(!res.ok && res.error).toBeTruthy();
  });
});

describe("parseRequestInput", () => {
  const form = (o: Record<string, string>) => new Map(Object.entries(o));
  const good = { type: "movie", tmdbId: "603", title: " The Matrix ", year: "1999", posterPath: "/abc.jpg" };
  it("reads a form", () => {
    expect(parseRequestInput(form(good))).toEqual({ type: "movie", tmdbId: 603, title: "The Matrix", year: 1999, posterPath: "/abc.jpg" });
  });
  it("year and poster are optional", () => {
    expect(parseRequestInput(form({ type: "series", tmdbId: "5", title: "ש" }))).toEqual({ type: "series", tmdbId: 5, title: "ש", year: null, posterPath: null });
    expect(parseRequestInput(form({ ...good, year: "abc", posterPath: "http://evil/x" }))).toMatchObject({ year: null, posterPath: null });
  });
  it("cuts a long title", () => {
    expect(parseRequestInput(form({ ...good, title: "x".repeat(300) }))?.title).toHaveLength(200);
  });
  it.each([
    [{ type: "tv" }],
    [{ type: "" }],
    [{ tmdbId: "0" }],
    [{ tmdbId: "abc" }],
    [{ tmdbId: "1.5" }],
    [{ tmdbId: "-3" }],
    [{ title: "   " }],
    [{ title: "" }],
  ])("refuses %j", (over) => expect(parseRequestInput(form({ ...good, ...over }))).toBeNull());
  it("refuses a missing field", () => {
    expect(parseRequestInput(form({}))).toBeNull();
    expect(parseRequestInput(form({ type: "movie", tmdbId: "1" }))).toBeNull();
  });
});

describe("requestMedia", () => {
  const movie = { type: "movie" as const, tmdbId: 603, title: "מטריקס", year: 1999, posterPath: "/m.jpg" };
  const series = { type: "series" as const, tmdbId: 1396, title: "שובר שורות", year: 2008, posterPath: null };
  const ctx = { user: "e2e@example.com", now: NOW, cfg };

  it("saves a movie as pending", async () => {
    expect(await requestMedia(db, movie, ctx)).toEqual({ ok: true, created: true });
    const doc = await db.repo<MediaRequest>(REQUESTS).get("movie-603");
    expect(doc).toMatchObject({ ...movie, tvdbId: null, status: "pending", requestedBy: "e2e@example.com", requestedAt: NOW, progress: null, episodes: null, message: "" });
  });

  it("a movie needs no TMDB call and no TMDB token", async () => {
    const fetchFn = vi.fn();
    expect(await requestMedia(db, movie, { ...ctx, cfg: null, fetchFn })).toEqual({ ok: true, created: true });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("a second request for the same title makes no new row", async () => {
    await requestMedia(db, movie, ctx);
    expect(await requestMedia(db, movie, { ...ctx, now: NOW + 1, user: "other@example.com" })).toEqual({ ok: true, created: false });
    const rows = await db.repo<MediaRequest>(REQUESTS).list();
    expect(rows).toHaveLength(1);
    expect(rows[0].requestedBy).toBe("e2e@example.com");
  });

  it("a movie and a series with the same TMDB id are different titles", async () => {
    await requestMedia(db, { ...movie, tmdbId: 7 }, ctx);
    await requestMedia(db, { ...series, tmdbId: 7 }, { ...ctx, fetchFn: async () => json({ tvdb_id: 9 }) });
    expect(await db.repo<MediaRequest>(REQUESTS).list()).toHaveLength(2);
  });

  it("a series carries its TVDB id", async () => {
    const fetchFn = vi.fn(async () => json({ tvdb_id: 81189 }));
    expect(await requestMedia(db, series, { ...ctx, fetchFn })).toEqual({ ok: true, created: true });
    expect(await db.repo<MediaRequest>(REQUESTS).get("series-1396")).toMatchObject({ tvdbId: 81189, status: "pending" });
  });

  it("a series without a TVDB id is saved as failed, with a message", async () => {
    await requestMedia(db, series, { ...ctx, fetchFn: async () => json({ tvdb_id: null }) });
    expect(await db.repo<MediaRequest>(REQUESTS).get("series-1396")).toMatchObject({ tvdbId: null, status: "failed", message: "אין מזהה TVDB לסדרה" });
  });

  it("saves nothing when TMDB does not answer for a series", async () => {
    expect(await requestMedia(db, series, { ...ctx, fetchFn: async () => json({}, 500) })).toEqual({ ok: false, reason: "tmdb" });
    expect(await db.repo<MediaRequest>(REQUESTS).list()).toHaveLength(0);
  });

  it("saves nothing for a series when TMDB is off", async () => {
    expect(await requestMedia(db, series, { ...ctx, cfg: null })).toEqual({ ok: false, reason: "tmdb" });
    expect(await db.repo<MediaRequest>(REQUESTS).list()).toHaveLength(0);
  });
});

describe("bridgePending", () => {
  it("lists only pending requests, oldest first, and notes the call", async () => {
    const repo = db.repo<MediaRequest>(REQUESTS);
    await repo.set("movie-1", row({ tmdbId: 1, requestedAt: 20, title: "second" }));
    await repo.set("movie-2", row({ tmdbId: 2, requestedAt: 10, title: "first" }));
    await repo.set("movie-3", row({ tmdbId: 3, status: "sent" }));
    await repo.set("movie-4", row({ tmdbId: 4, status: "ready" }));
    const list = await bridgePending(db, NOW);
    expect(list.map((r) => r.id)).toEqual(["movie-2", "movie-1"]);
    expect(list[0]).toEqual({ id: "movie-2", type: "movie", tmdbId: 2, tvdbId: null, title: "first", year: 2020 });
    expect((await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID))?.lastSeenAt).toBe(NOW);
  });

  it("an empty list is fine", async () => {
    expect(await bridgePending(db, NOW)).toEqual([]);
  });

  it("keeps the library the bridge sent", async () => {
    await db.repo<BridgeDoc>(BRIDGE).set(BRIDGE_ID, { lastSeenAt: 1, movieTmdbIds: [5], seriesTvdbIds: [6] });
    await bridgePending(db, NOW);
    expect(await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID)).toMatchObject({ lastSeenAt: NOW, movieTmdbIds: [5], seriesTvdbIds: [6] });
  });
});

describe("bridgeActive", () => {
  it("lists only sent and downloading requests", async () => {
    const repo = db.repo<MediaRequest>(REQUESTS);
    await repo.set("movie-1", row({ tmdbId: 1, status: "downloading", requestedAt: 20 }));
    await repo.set("movie-2", row({ tmdbId: 2, status: "sent", requestedAt: 10 }));
    await repo.set("movie-3", row({ tmdbId: 3, status: "pending" }));
    await repo.set("movie-4", row({ tmdbId: 4, status: "ready" }));
    await repo.set("movie-5", row({ tmdbId: 5, status: "failed" }));
    expect(await bridgeActive(db)).toEqual([
      { id: "movie-2", type: "movie", tmdbId: 2, tvdbId: null },
      { id: "movie-1", type: "movie", tmdbId: 1, tvdbId: null },
    ]);
  });

  it("the answer carries it next to pending", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row({ status: "sent" }));
    const res = await bridgePendingAnswer("Bearer tok-x", db, NOW, { MEDIA_BRIDGE_TOKEN: "tok-x" });
    expect(res.body).toMatchObject({ requests: [], active: [{ id: "movie-1" }] });
  });
});

describe("applyReport", () => {
  const later = NOW + MIN;
  const get = (id: string) => db.repo<MediaRequest>(REQUESTS).get(id);

  it("moves a request along and sets lastSeenAt", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    const res = await applyReport(db, { updates: [{ id: "movie-1", status: "downloading", progress: 45 }] }, later);
    expect(res).toEqual({ applied: 1, skipped: 0 });
    expect(await get("movie-1")).toMatchObject({ status: "downloading", progress: 45, updatedAt: later });
    expect((await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID))?.lastSeenAt).toBe(later);
  });

  it("ready is 100% and keeps the episode count; the message is cleared", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("series-1", row({ type: "series", status: "downloading", progress: 40, message: "old" }));
    await applyReport(db, { updates: [{ id: "series-1", status: "ready", episodes: 8 }] }, later);
    expect(await get("series-1")).toMatchObject({ status: "ready", progress: 100, episodes: 8, message: "" });
  });

  it("a failure keeps the bridge's short message", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    await applyReport(db, { updates: [{ id: "movie-1", status: "failed", message: "אין תוצאות" }] }, later);
    expect(await get("movie-1")).toMatchObject({ status: "failed", message: "אין תוצאות", progress: null });
  });

  it("a repeat of the same status keeps its message when none is sent (failed)", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row({ status: "failed", message: "אין תוצאות" }));
    await applyReport(db, { updates: [{ id: "movie-1", status: "failed" }] }, later);
    expect(await get("movie-1")).toMatchObject({ status: "failed", message: "אין תוצאות" });
  });

  it("downloading without progress keeps the last progress; searching resets it", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row({ status: "downloading", progress: 30 }));
    await applyReport(db, { updates: [{ id: "movie-1", status: "downloading" }] }, later);
    expect((await get("movie-1"))?.progress).toBe(30);
    await db.repo<MediaRequest>(REQUESTS).set("movie-2", row({ status: "failed", progress: 30 }));
    await applyReport(db, { updates: [{ id: "movie-2", status: "sent" }] }, later);
    expect((await get("movie-2"))?.progress).toBeNull();
  });

  it("skips an invalid status change and an unknown id, and changes nothing", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row({ status: "ready", progress: 100 }));
    const res = await applyReport(
      db,
      { updates: [{ id: "movie-1", status: "downloading", progress: 5 }, { id: "nope", status: "sent" }] },
      later,
    );
    expect(res).toEqual({ applied: 0, skipped: 2 });
    expect(await get("movie-1")).toMatchObject({ status: "ready", progress: 100, updatedAt: NOW });
    expect(await get("nope")).toBeUndefined();
  });

  it("never deletes", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    await applyReport(db, { updates: [] }, later);
    expect(await db.repo<MediaRequest>(REQUESTS).list()).toHaveLength(1);
  });

  it("stores the library lists, and keeps them on a report without one", async () => {
    await applyReport(db, { updates: [], library: { movieTmdbIds: [1, 2], seriesTvdbIds: [3] } }, later);
    expect(await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID)).toMatchObject({ movieTmdbIds: [1, 2], seriesTvdbIds: [3] });
    await applyReport(db, { updates: [] }, later + 1);
    expect(await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID)).toMatchObject({ lastSeenAt: later + 1, movieTmdbIds: [1, 2], seriesTvdbIds: [3] });
  });
});

describe("searchState", () => {
  const lib = { movieTmdbIds: [10], seriesTvdbIds: [500] };
  const asked = new Map<string, MediaRequest>([
    ["movie-20", { id: "movie-20", ...row({ tmdbId: 20 }) }],
    ["series-30", { id: "series-30", ...row({ type: "series", tmdbId: 30, tvdbId: 500 }) }],
    ["series-31", { id: "series-31", ...row({ type: "series", tmdbId: 31, tvdbId: 501 }) }],
    ["series-32", { id: "series-32", ...row({ type: "series", tmdbId: 32, tvdbId: null }) }],
  ]);
  it.each([
    [{ type: "movie", tmdbId: 10 }, "have"],
    [{ type: "movie", tmdbId: 20 }, "requested"],
    [{ type: "movie", tmdbId: 99 }, "can-request"],
    [{ type: "series", tmdbId: 30 }, "have"],
    [{ type: "series", tmdbId: 31 }, "requested"],
    [{ type: "series", tmdbId: 32 }, "requested"],
    [{ type: "series", tmdbId: 10 }, "can-request"],
  ] as const)("%j is %s", (r, want) => expect(searchState(r, asked, lib)).toBe(want));
});

describe("loadMedia", () => {
  const env = { TMDB_TOKEN: "tok", TMDB_API_BASE: "https://tmdb.test/3", TMDB_IMAGE_BASE: "https://img.test/w92" };
  const results = [
    { media_type: "movie", id: 10, title: "יש בספרייה", release_date: "2001-01-01" },
    { media_type: "movie", id: 20, title: "כבר ביקשנו", release_date: "2002-01-01" },
    { media_type: "tv", id: 30, name: "חדשה", first_air_date: "2003-01-01" },
  ];

  async function seed() {
    await db.repo<BridgeDoc>(BRIDGE).set(BRIDGE_ID, { lastSeenAt: NOW - MIN, movieTmdbIds: [10], seriesTvdbIds: [] });
    const repo = db.repo<MediaRequest>(REQUESTS);
    await repo.set("movie-20", row({ tmdbId: 20, title: "כבר ביקשנו", requestedAt: NOW - 24 * 60 * MIN, status: "downloading", progress: 45 }));
    await repo.set("series-5", row({ type: "series", tmdbId: 5, tvdbId: 55, title: "סדרה", requestedAt: NOW, status: "ready", episodes: 8 }));
  }

  it("lists requests newest first with a label and a day", async () => {
    await seed();
    const view = await loadMedia(db, "", { now: NOW, env });
    expect(view.requests.map((r) => [r.title, r.when, r.label])).toEqual([
      ["סדרה", "היום", "מוכן · 8 פרקים"],
      ["כבר ביקשנו", "אתמול", "יורד · 45%"],
    ]);
    expect(view.search).toBe("idle");
    expect(view.offline).toBeNull();
    expect(view.imageBase).toBe("https://img.test/w92");
  });

  it("marks each result: in the library, asked for, or open to ask", async () => {
    await seed();
    const fetchFn = vi.fn(async () => json({ results }));
    const view = await loadMedia(db, " שם ", { now: NOW, env, fetchFn });
    expect(view.search).toMatchObject({ query: "שם" });
    const rows = (view.search as { rows: { title: string; state: string }[] }).rows;
    expect(rows.map((r) => [r.title, r.state])).toEqual([
      ["יש בספרייה", "have"],
      ["כבר ביקשנו", "requested"],
      ["חדשה", "can-request"],
    ]);
  });

  it("says the search is off when there is no TMDB token, and still lists requests", async () => {
    await seed();
    const view = await loadMedia(db, "x", { now: NOW, env: { TMDB_TOKEN: "unset" } });
    expect(view.search).toBe("off");
    expect(view.requests).toHaveLength(2);
    expect(view.imageBase).toBe("https://image.tmdb.org/t/p/w92");
  });

  it("says so when TMDB fails", async () => {
    const view = await loadMedia(db, "x", { now: NOW, env, fetchFn: async () => json({}, 500) });
    expect(view.search).toBe("error");
  });

  it("shows the offline line", async () => {
    await db.repo<BridgeDoc>(BRIDGE).set(BRIDGE_ID, { lastSeenAt: NOW - 20 * MIN, movieTmdbIds: [], seriesTvdbIds: [] });
    expect((await loadMedia(db, "", { now: NOW, env })).offline).toBe("המחשב בבית לא מחובר (נראה לאחרונה ב-11:40)");
  });

  it("with nothing saved: never connected, no rows", async () => {
    const view = await loadMedia(db, "", { env });
    expect(view.requests).toEqual([]);
    expect(view.offline).toBe("המחשב בבית עוד לא התחבר");
  });

  it("requestId is type and TMDB id", () => expect(requestId("series", 4)).toBe("series-4"));
});

describe("pageNow", () => {
  const clock = () => 42;
  const e2e = { AUTH_E2E_LOGIN: "1" };
  it("honors ?now only on the e2e server", () => {
    expect(pageNow("1796205600000", e2e, clock)).toBe(1796205600000);
    expect(pageNow("1796205600000", {}, clock)).toBe(42);
    expect(pageNow("1796205600000", { AUTH_E2E_LOGIN: "1", K_SERVICE: "home-app" }, clock)).toBe(42);
  });
  it.each([[undefined], ["abc"], ["12"], ["-5"], [["1796205600000"]], [""]])("ignores %j", (param) => {
    expect(pageNow(param, e2e, clock)).toBe(42);
  });
  it("uses the real clock by default", () => {
    expect(Math.abs(pageNow(undefined) - Date.now())).toBeLessThan(1000);
  });
});

describe("bridge answers", () => {
  const env = { MEDIA_BRIDGE_TOKEN: "tok-1" };
  const good = "Bearer tok-1";

  it("pending: 401 without the token, and it does not touch the data", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    expect(await bridgePendingAnswer(null, db, NOW, env)).toEqual({ status: 401, body: { error: "unauthorized" } });
    expect(await bridgePendingAnswer("Bearer nope", db, NOW, env)).toMatchObject({ status: 401 });
    expect(await bridgePendingAnswer(good, db, NOW, { MEDIA_BRIDGE_TOKEN: "unset" })).toMatchObject({ status: 401 });
    expect(await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID)).toBeUndefined();
  });

  it("pending: the list", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    const res = await bridgePendingAnswer(good, db, NOW, env);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ requests: [{ id: "movie-1" }] });
  });

  it("report: 401 without the token, and nothing changes", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    const res = await bridgeReportAnswer("Bearer nope", { updates: [{ id: "movie-1", status: "ready" }] }, db, NOW, env);
    expect(res.status).toBe(401);
    expect((await db.repo<MediaRequest>(REQUESTS).get("movie-1"))?.status).toBe("pending");
  });

  it("report: the token is checked before the body (a bad body with a bad token is 401)", async () => {
    expect((await bridgeReportAnswer("Bearer nope", null, db, NOW, env)).status).toBe(401);
  });

  it("report: 400 for a bad body", async () => {
    expect(await bridgeReportAnswer(good, null, db, NOW, env)).toEqual({ status: 400, body: { error: "body must be an object" } });
  });

  it("report: applies and counts", async () => {
    await db.repo<MediaRequest>(REQUESTS).set("movie-1", row());
    const res = await bridgeReportAnswer(good, { updates: [{ id: "movie-1", status: "ready" }, { id: "x", status: "ready" }] }, db, NOW + 1, env);
    expect(res).toEqual({ status: 200, body: { ok: true, applied: 1, skipped: 1 } });
  });
});
