import { describe, expect, it } from "vitest";
import { BridgeAuthError, LIBRARY_EVERY_MS, newState, readConfig, runRound, type BridgeCtx } from "./media-bridge";

const ENV = {
  APP_URL: "https://app.example/",
  MEDIA_BRIDGE_TOKEN: "tok",
  SONARR_URL: "http://sonarr:8989/",
  SONARR_API_KEY: "sk",
  SONARR_ROOT_FOLDER: "/tv",
  SONARR_QUALITY_PROFILE_ID: "4",
  RADARR_URL: "http://radarr:7878",
  RADARR_API_KEY: "rk",
  RADARR_ROOT_FOLDER: "/movies",
  RADARR_QUALITY_PROFILE_ID: " 6 ",
};

describe("readConfig", () => {
  it("reads and cleans the env", () => {
    expect(readConfig(ENV)).toEqual({
      ok: true,
      config: {
        appUrl: "https://app.example",
        token: "tok",
        sonarr: { url: "http://sonarr:8989", apiKey: "sk", rootFolder: "/tv", qualityProfileId: 4 },
        radarr: { url: "http://radarr:7878", apiKey: "rk", rootFolder: "/movies", qualityProfileId: 6 },
      },
    });
  });
  it.each([
    [{ ...ENV, APP_URL: undefined }, ["APP_URL"]],
    [{ ...ENV, SONARR_API_KEY: "  ", RADARR_URL: "" }, ["SONARR_API_KEY", "RADARR_URL"]],
    [{ ...ENV, SONARR_QUALITY_PROFILE_ID: "hd", RADARR_QUALITY_PROFILE_ID: "1.5" }, ["SONARR_QUALITY_PROFILE_ID", "RADARR_QUALITY_PROFILE_ID"]],
  ])("lists what is wrong %#", (env, expected) => {
    expect(readConfig(env)).toEqual({ ok: false, problems: expected });
  });
  it("lists all ten when nothing is set", () => {
    const r = readConfig({});
    expect(r.ok === false && r.problems).toHaveLength(10);
  });
});

type Handler = (url: URL) => unknown;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** A fake world: handlers by "METHOD host/path". Unknown calls fail the test. */
function world(handlers: Record<string, Handler>) {
  const calls: { key: string; body: unknown; headers: Record<string, string> }[] = [];
  const logs: string[] = [];
  const fetchFn = async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    const key = `${init.method ?? "GET"} ${u.host}${u.pathname}`;
    calls.push({ key, body: init.body ? JSON.parse(init.body as string) : undefined, headers: init.headers as Record<string, string> });
    const h = handlers[key];
    if (!h) throw new Error(`unexpected ${key}`);
    const out = h(u);
    if (out instanceof Error) throw out;
    return out instanceof Response ? out : json(out);
  };
  let t = 1_000_000;
  const ctx: BridgeCtx = {
    cfg: (readConfig(ENV) as { ok: true; config: BridgeCtx["cfg"] }).config,
    fetchFn,
    log: (l) => logs.push(l),
    now: () => t,
  };
  return { ctx, calls, logs, advance: (ms: number) => (t += ms) };
}

const APP = "app.example";
const pendingKey = `GET ${APP}/api/media/bridge/pending`;
const reportKey = `POST ${APP}/api/media/bridge/report`;
const base = (over: Record<string, Handler> = {}): Record<string, Handler> => ({
  [reportKey]: () => ({ ok: true }),
  "GET sonarr:8989/api/v3/queue": () => ({ records: [] }),
  "GET radarr:7878/api/v3/queue": () => ({ records: [] }),
  "GET radarr:7878/api/v3/movie": () => [{ tmdbId: 11 }, { tmdbId: 12 }, { tmdbId: 0 }, {}],
  "GET sonarr:8989/api/v3/series": () => [{ tvdbId: 21 }],
  ...over,
});
const req = (over: object) => ({ id: "series-1", type: "series", tmdbId: 1, tvdbId: 100, title: "T", year: 2020, ...over });
const movieReq = req({ id: "movie-5", type: "movie", tmdbId: 5, tvdbId: null });
const reports = (calls: { key: string; body: unknown }[]) => calls.filter((c) => c.key === reportKey).map((c) => c.body as { updates: unknown[]; library?: unknown });

describe("runRound: adding", () => {
  it("adds a series with all seasons monitored, then reports sent and the library", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [req({})] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ title: "T", tvdbId: 100, seasons: [{ seasonNumber: 0, monitored: false }, { seasonNumber: 1, monitored: false }] }],
        "POST sonarr:8989/api/v3/series": () => ({ id: 9 }),
        "GET sonarr:8989/api/v3/series/9": () => ({ statistics: { episodeFileCount: 0 } }),
      }),
    );
    await runRound(newState(), w.ctx);
    const add = w.calls.find((c) => c.key === "POST sonarr:8989/api/v3/series")!;
    expect(add.body).toMatchObject({
      tvdbId: 100,
      qualityProfileId: 4,
      rootFolderPath: "/tv",
      monitored: true,
      seasonFolder: true,
      seasons: [{ seasonNumber: 0, monitored: true }, { seasonNumber: 1, monitored: true }],
      addOptions: { searchForMissingEpisodes: true },
    });
    expect(add.headers["x-api-key"]).toBe("sk");
    expect(w.calls.find((c) => c.key === pendingKey)!.headers.authorization).toBe("Bearer tok");
    expect(reports(w.calls)).toEqual([{ updates: [{ id: "series-1", status: "sent" }], library: { movieTmdbIds: [11, 12], seriesTvdbIds: [21] } }]);
    expect(w.logs.some((l) => l.startsWith('added series "T"'))).toBe(true);
  });

  it("adds a movie", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [movieReq] }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": (u) => ({ tmdbId: Number(u.searchParams.get("tmdbId")), title: "M" }),
        "POST radarr:7878/api/v3/movie": () => ({ id: 3 }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: false }),
      }),
    );
    await runRound(newState(), w.ctx);
    expect(w.calls.find((c) => c.key === "POST radarr:7878/api/v3/movie")!.body).toMatchObject({
      tmdbId: 5,
      qualityProfileId: 6,
      rootFolderPath: "/movies",
      monitored: true,
      addOptions: { searchForMovie: true },
    });
    expect(reports(w.calls)[0].updates).toEqual([{ id: "movie-5", status: "sent" }]);
  });

  it("does not add what Sonarr/Radarr already have; with files it is ready", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [req({}), movieReq] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ id: 9, tvdbId: 100 }],
        "GET sonarr:8989/api/v3/series/9": () => ({ statistics: { episodeFileCount: 8 } }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ id: 3, tmdbId: 5 }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: true }),
      }),
    );
    await runRound(newState(), w.ctx);
    expect(w.calls.some((c) => c.key.startsWith("POST") && !c.key.includes("bridge"))).toBe(false);
    expect(reports(w.calls)[0].updates).toEqual([
      { id: "series-1", status: "ready", episodes: 8 },
      { id: "movie-5", status: "ready" },
    ]);
    expect(w.logs.some((l) => l.startsWith("found movie"))).toBe(true);
  });

  it("reports download progress, then ready, and sends nothing when unchanged", async () => {
    let movieFile = false;
    let queue: unknown[] = [
      { movieId: 3, size: 1000, sizeleft: 750 },
      { seriesId: 9, size: 100, sizeleft: 50 },
      { seriesId: 9, size: 100, sizeleft: 0 },
    ];
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [req({}), movieReq] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ id: 9, tvdbId: 100 }],
        "GET sonarr:8989/api/v3/series/9": () => ({ statistics: { episodeFileCount: 2 } }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ id: 3, tmdbId: 5 }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: movieFile }),
        "GET sonarr:8989/api/v3/queue": () => ({ records: queue }),
        "GET radarr:7878/api/v3/queue": () => ({ records: queue }),
      }),
    );
    const state = newState();
    await runRound(state, w.ctx);
    expect(reports(w.calls)[0].updates).toEqual([
      { id: "series-1", status: "downloading", progress: 75 },
      { id: "movie-5", status: "downloading", progress: 25 },
    ]);
    // Next round the app has nothing pending; tracked titles are followed, nothing changed.
    const again = world(
      base({
        [pendingKey]: () => ({ requests: [] }),
        "GET sonarr:8989/api/v3/series/9": () => ({ statistics: { episodeFileCount: 2 } }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: movieFile }),
        "GET sonarr:8989/api/v3/queue": () => ({ records: queue }),
        "GET radarr:7878/api/v3/queue": () => ({ records: queue }),
      }),
    );
    await runRound(state, again.ctx);
    expect(reports(again.calls)).toEqual([]);
    // Downloads finish.
    movieFile = true;
    queue = [];
    again.advance(60_000);
    await runRound(state, again.ctx);
    expect(reports(again.calls)).toEqual([{ updates: [{ id: "series-1", status: "ready", episodes: 2 }, { id: "movie-5", status: "ready" }] }]);
    expect(state.tracked.size).toBe(0);
  });

  it("treats a queue record with no size as 0%", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [movieReq] }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ id: 3, tmdbId: 5 }),
        "GET radarr:7878/api/v3/movie/3": () => ({}),
        "GET radarr:7878/api/v3/queue": () => ({ records: [{ movieId: 3 }] }),
      }),
    );
    await runRound(newState(), w.ctx);
    expect(reports(w.calls)[0].updates).toEqual([{ id: "movie-5", status: "downloading", progress: 0 }]);
  });
});

describe("runRound: errors", () => {
  it.each([
    ["series lookup is empty", req({}), { "GET sonarr:8989/api/v3/series/lookup": () => [] }],
    ["series lookup is 404", req({}), { "GET sonarr:8989/api/v3/series/lookup": () => json({}, 404) }],
    ["series has no tvdb id", req({ tvdbId: null }), {}],
    ["movie lookup is 404", movieReq, { "GET radarr:7878/api/v3/movie/lookup/tmdb": () => json({}, 404) }],
    ["movie lookup has no tmdb id", movieReq, { "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({}) }],
  ])("marks failed when %s", async (_n, request, extra) => {
    const w = world(base({ [pendingKey]: () => ({ requests: [request] }), ...extra }));
    const state = newState();
    await runRound(state, w.ctx);
    expect(reports(w.calls)[0].updates).toEqual([{ id: (request as { id: string }).id, status: "failed", message: "לא נמצא ב-Sonarr/Radarr" }]);
    expect(state.tracked.size).toBe(0);
  });

  it.each([
    ["network error", () => new Error("ECONNREFUSED")],
    ["server error", () => json({}, 503)],
    ["bad json", () => new Response("<html>", { status: 200 })],
  ])("Sonarr down (%s): retry, never failed, no report", async (_n, down) => {
    const w = world({
      [pendingKey]: () => ({ requests: [req({})] }),
      "GET sonarr:8989/api/v3/series/lookup": down,
      "GET radarr:7878/api/v3/movie": () => [],
      "GET sonarr:8989/api/v3/series": down,
    });
    await runRound(newState(), w.ctx);
    expect(w.calls.some((c) => c.key === reportKey)).toBe(false);
    expect(w.logs.filter((l) => l.startsWith("retry later"))).toHaveLength(2);
  });

  it("a non-Error throw is still a retry", async () => {
    const w = world({
      [pendingKey]: () => ({ requests: [req({})] }),
      "GET sonarr:8989/api/v3/series/lookup": () => {
        throw "boom";
      },
      [reportKey]: () => ({ ok: true }),
      "GET radarr:7878/api/v3/movie": () => [],
      "GET sonarr:8989/api/v3/series": () => [],
    });
    await runRound(newState(), w.ctx);
    expect(w.logs.some((l) => l.includes("boom"))).toBe(true);
  });

  it("retries when Sonarr adds but sends no id", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [req({})] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ tvdbId: 100 }],
        "POST sonarr:8989/api/v3/series": () => ({}),
      }),
    );
    await runRound(newState(), w.ctx);
    expect(w.logs.some((l) => l.includes("sent no id"))).toBe(true);
    expect(reports(w.calls)[0].updates).toEqual([]);
  });

  it("retries when Radarr adds but sends no id", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [movieReq] }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ tmdbId: 5 }),
        "POST radarr:7878/api/v3/movie": () => ({}),
      }),
    );
    await runRound(newState(), w.ctx);
    expect(w.logs.some((l) => l.includes("Radarr added"))).toBe(true);
  });

  it("fetches the queue once for several tracked titles of one kind", async () => {
    const state = newState();
    state.tracked.set("movie-1", { kind: "movie", arrId: 1 });
    state.tracked.set("movie-2", { kind: "movie", arrId: 2 });
    state.libraryAt = 1_000_000;
    const w = world({
      [pendingKey]: () => ({ requests: [] }),
      "GET radarr:7878/api/v3/queue": () => ({ records: [] }),
      "GET radarr:7878/api/v3/movie/1": () => ({}),
      "GET radarr:7878/api/v3/movie/2": () => ({}),
      [reportKey]: () => ({ ok: true }),
    });
    await runRound(state, w.ctx);
    expect(w.calls.filter((c) => c.key === "GET radarr:7878/api/v3/queue")).toHaveLength(1);
  });

  it("keeps following a tracked title when its status call fails", async () => {
    const state = newState();
    state.tracked.set("series-1", { kind: "series", arrId: 9 });
    state.libraryAt = 1_000_000;
    const w = world({
      [pendingKey]: () => ({ requests: [] }),
      "GET sonarr:8989/api/v3/queue": () => json({}, 500),
    });
    await runRound(state, w.ctx);
    expect(state.tracked.size).toBe(1);
    expect(w.logs.some((l) => l.includes("status of series-1"))).toBe(true);
  });

  it("stops on 401 from the app", async () => {
    const w = world({ [pendingKey]: () => json({}, 401) });
    await expect(runRound(newState(), w.ctx)).rejects.toBeInstanceOf(BridgeAuthError);
  });

  it("stops on 401 from the report", async () => {
    const w = world(base({ [pendingKey]: () => ({ requests: [] }), [reportKey]: () => json({}, 401) }));
    await expect(runRound(newState(), w.ctx)).rejects.toBeInstanceOf(BridgeAuthError);
  });

  it("an app error is thrown for the runner to retry, and a failed report keeps state for next time", async () => {
    const w = world(base({ [pendingKey]: () => json({}, 502) }));
    await expect(runRound(newState(), w.ctx)).rejects.toThrow("answered 502");
    const w2 = world(
      base({
        [pendingKey]: () => ({ requests: [req({})] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ id: 9, tvdbId: 100 }],
        "GET sonarr:8989/api/v3/series/9": () => ({}),
        [reportKey]: () => json({}, 500),
      }),
    );
    const state = newState();
    await expect(runRound(state, w2.ctx)).rejects.toThrow("answered 500");
    expect(state.reported.size).toBe(0);
    expect(state.libraryAt).toBeNull();
  });

  it("ignores junk in the pending list", async () => {
    const w = world(base({ [pendingKey]: () => ({ requests: [{ id: 1 }, { id: "x", type: "game", tmdbId: 1 }, { id: "y", type: "movie", tmdbId: "z" }, "no"] }) }));
    await runRound(newState(), w.ctx);
    expect(reports(w.calls)[0].updates).toEqual([]);
  });

  it("copes with an empty pending body and a title without a name", async () => {
    await runRound(newState(), world(base({ [pendingKey]: () => ({}) })).ctx);
    const w2 = world(
      base({
        [pendingKey]: () => ({ requests: [{ id: "series-2", type: "series", tmdbId: 2, tvdbId: 7 }] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [],
      }),
    );
    await runRound(newState(), w2.ctx);
    expect(w2.logs[0]).toContain('"series-2"');
  });
});

describe("runRound: library", () => {
  it("sends the library every 10 minutes, not every round", async () => {
    const w = world(base({ [pendingKey]: () => ({ requests: [] }) }));
    const state = newState();
    await runRound(state, w.ctx);
    expect(reports(w.calls)).toHaveLength(1);
    w.advance(LIBRARY_EVERY_MS - 1);
    await runRound(state, w.ctx);
    expect(reports(w.calls)).toHaveLength(1);
    w.advance(1);
    await runRound(state, w.ctx);
    expect(reports(w.calls)).toHaveLength(2);
    expect(reports(w.calls)[1]).toEqual({ updates: [], library: { movieTmdbIds: [11, 12], seriesTvdbIds: [21] } });
  });

  it("never sends a half library: one side down means none", async () => {
    const w = world(base({ [pendingKey]: () => ({ requests: [] }), "GET radarr:7878/api/v3/movie": () => json({}, 500) }));
    await runRound(newState(), w.ctx);
    expect(w.calls.some((c) => c.key === reportKey)).toBe(false);
  });

  it("copes with odd library answers", async () => {
    const w = world(
      base({ [pendingKey]: () => ({ requests: [] }), "GET radarr:7878/api/v3/movie": () => ({}), "GET sonarr:8989/api/v3/series": () => ["x", { tvdbId: 1.5 }, { tvdbId: 3 }] }),
    );
    await runRound(newState(), w.ctx);
    expect(reports(w.calls)[0].library).toEqual({ movieTmdbIds: [], seriesTvdbIds: [3] });
  });
});

describe("runRound: after a restart", () => {
  const seriesActive = { id: "series-1", type: "series", tmdbId: 1, tvdbId: 100 };
  const movieActive = { id: "movie-5", type: "movie", tmdbId: 5, tvdbId: null };

  it("follows an active request again: progress, then ready", async () => {
    let done = false;
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [], active: [seriesActive, movieActive] }),
        "GET sonarr:8989/api/v3/series/lookup": (u) => {
          expect(u.searchParams.get("term")).toBe("tvdb:100");
          return [{ id: 9, tvdbId: 100 }];
        },
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ id: 3, tmdbId: 5 }),
        "GET sonarr:8989/api/v3/series/9": () => ({ statistics: { episodeFileCount: done ? 4 : 0 } }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: done }),
        "GET sonarr:8989/api/v3/queue": () => ({ records: done ? [] : [{ seriesId: 9, size: 100, sizeleft: 40 }] }),
        "GET radarr:7878/api/v3/queue": () => ({ records: done ? [] : [{ movieId: 3, size: 100, sizeleft: 90 }] }),
      }),
    );
    const state = newState();
    await runRound(state, w.ctx);
    expect(reports(w.calls)[0].updates).toEqual([
      { id: "series-1", status: "downloading", progress: 60 },
      { id: "movie-5", status: "downloading", progress: 10 },
    ]);
    expect(w.logs.some((l) => l.startsWith("following again series"))).toBe(true);
    done = true;
    w.advance(60_000);
    await runRound(state, w.ctx);
    expect(reports(w.calls)[1].updates).toEqual([
      { id: "series-1", status: "ready", episodes: 4 },
      { id: "movie-5", status: "ready" },
    ]);
    expect(state.tracked.size).toBe(0);
  });

  it("does not look up what it already follows or has just handled", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [movieReq], active: [movieActive, seriesActive] }),
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ id: 3, tmdbId: 5 }),
        "GET radarr:7878/api/v3/movie/3": () => ({ hasFile: false }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ id: 9, tvdbId: 100 }],
        "GET sonarr:8989/api/v3/series/9": () => ({}),
      }),
    );
    const state = newState();
    await runRound(state, w.ctx);
    expect(w.calls.filter((c) => c.key === "GET radarr:7878/api/v3/movie/lookup/tmdb")).toHaveLength(1);
    await runRound(state, w.ctx);
    expect(w.calls.filter((c) => c.key === "GET sonarr:8989/api/v3/series/lookup")).toHaveLength(1);
  });

  it("reports failed when Sonarr/Radarr no longer have it", async () => {
    const junk = [{ id: 7, type: "movie" }, { id: "x", type: "tv", tmdbId: 1 }];
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [], active: [seriesActive, movieActive, { ...seriesActive, id: "series-2", tvdbId: null }, ...junk] }),
        "GET sonarr:8989/api/v3/series/lookup": () => [{ tvdbId: 100 }],
        "GET radarr:7878/api/v3/movie/lookup/tmdb": () => ({ tmdbId: 5 }),
      }),
    );
    const state = newState();
    await runRound(state, w.ctx);
    const msg = "הוסר מהמחשב בבית";
    expect(reports(w.calls)[0].updates).toEqual([
      { id: "series-1", status: "failed", message: msg },
      { id: "movie-5", status: "failed", message: msg },
      { id: "series-2", status: "failed", message: msg },
    ]);
    expect(state.tracked.size).toBe(0);
  });

  it("retries later when Sonarr is unreachable", async () => {
    const w = world(
      base({
        [pendingKey]: () => ({ requests: [], active: [seriesActive] }),
        "GET sonarr:8989/api/v3/series/lookup": () => new Response("x", { status: 500 }),
      }),
    );
    const state = newState();
    await runRound(state, w.ctx);
    expect(state.tracked.size).toBe(0);
    expect(w.logs.some((l) => l.startsWith("retry later series series-1"))).toBe(true);
  });

  it("an answer with no active list works as before", async () => {
    const w = world(base({ [pendingKey]: () => ({ requests: [] }) }));
    await runRound(newState(), w.ctx);
    expect(w.logs.some((l) => l.includes("following again"))).toBe(false);
  });
});
