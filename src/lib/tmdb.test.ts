import { describe, expect, it, vi } from "vitest";
import { posterUrl, searchMedia, tmdbConfig, tvdbIdOf, type TmdbConfig } from "./tmdb";

const cfg: TmdbConfig = { token: "tok", base: "https://tmdb.test/3", imageBase: "https://img.test/w92" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe("tmdbConfig", () => {
  it.each([[{}], [{ TMDB_TOKEN: "" }], [{ TMDB_TOKEN: "  " }], [{ TMDB_TOKEN: "unset" }]])("%j is off", (env) => {
    expect(tmdbConfig(env)).toBeNull();
  });

  it("reads the token and defaults", () => {
    expect(tmdbConfig({ TMDB_TOKEN: " abc " })).toEqual({
      token: "abc",
      base: "https://api.themoviedb.org/3",
      imageBase: "https://image.tmdb.org/t/p/w92",
    });
  });

  it("takes test bases and trims trailing slashes", () => {
    expect(tmdbConfig({ TMDB_TOKEN: "a", TMDB_API_BASE: "http://x/3/", TMDB_IMAGE_BASE: "http://x/img//" })).toMatchObject({
      base: "http://x/3",
      imageBase: "http://x/img",
    });
  });

  it("reads process.env by default", () => {
    expect(tmdbConfig()).toBeNull();
  });
});

describe("posterUrl", () => {
  it.each([
    ["/a.jpg", "https://img.test/w92/a.jpg"],
    [null, null],
    [undefined, null],
    ["", null],
    ["http://evil/x.jpg", null],
  ])("%s", (path, want) => expect(posterUrl(cfg, path)).toBe(want));
});

describe("searchMedia", () => {
  it("asks TMDB in Hebrew with the token in a header, never in the URL", async () => {
    const fetchFn = vi.fn(async () => json({ results: [] }));
    await searchMedia(cfg, "  הארי פוטר ", fetchFn);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/search/multi?");
    expect(new URL(url).searchParams.get("query")).toBe("הארי פוטר");
    expect(new URL(url).searchParams.get("language")).toBe("he-IL");
    expect(url).not.toContain("tok");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("an empty query does not call TMDB", async () => {
    const fetchFn = vi.fn();
    expect(await searchMedia(cfg, "   ", fetchFn)).toEqual({ ok: true, results: [] });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("keeps movies and series, drops people and junk, falls back to the original title", async () => {
    const results = [
      { media_type: "movie", id: 1, title: "הסרט", original_title: "The Movie", release_date: "2019-05-01", poster_path: "/m.jpg" },
      { media_type: "tv", id: 2, name: "הסדרה", original_name: "The Show", first_air_date: "2020-01-01", poster_path: null },
      { media_type: "movie", id: 3, title: "", original_title: "English Only", release_date: "", poster_path: "nope" },
      { media_type: "tv", id: 4, name: " ", original_name: "Show Only", first_air_date: "x" },
      { media_type: "person", id: 5, name: "Someone" },
      { media_type: "movie", id: 6, title: "", original_title: "" },
      { media_type: "tv", id: 7, name: "", original_name: "" },
      { media_type: "movie", id: "8", title: "bad id" },
      { media_type: "movie", id: -1, title: "bad id" },
      { media_type: "movie", id: 9 },
      null,
      "text",
    ];
    const res = await searchMedia(cfg, "x", async () => json({ results }));
    expect(res).toEqual({
      ok: true,
      results: [
        { type: "movie", tmdbId: 1, title: "הסרט", year: 2019, posterPath: "/m.jpg" },
        { type: "series", tmdbId: 2, title: "הסדרה", year: 2020, posterPath: null },
        { type: "movie", tmdbId: 3, title: "English Only", year: null, posterPath: null },
        { type: "series", tmdbId: 4, title: "Show Only", year: null, posterPath: null },
      ],
    });
  });

  it("returns at most 12 rows", async () => {
    const results = Array.from({ length: 30 }, (_, i) => ({ media_type: "movie", id: i + 1, title: `t${i}` }));
    const res = await searchMedia(cfg, "x", async () => json({ results }));
    expect(res.ok && res.results).toHaveLength(12);
  });

  it.each([
    ["an error status", async () => json({}, 500)],
    ["an auth error", async () => json({}, 401)],
    ["a body without results", async () => json({ other: 1 })],
    ["a network error", async () => Promise.reject(new Error("down"))],
    ["a body that is not JSON", async () => new Response("<html>")],
  ])("is not ok on %s", async (_n, fetchFn) => {
    expect(await searchMedia(cfg, "x", fetchFn)).toEqual({ ok: false });
  });
});

describe("tvdbIdOf", () => {
  it("reads the id", async () => {
    const fetchFn = vi.fn(async () => json({ tvdb_id: 81189 }));
    expect(await tvdbIdOf(cfg, 1396, fetchFn)).toBe(81189);
    expect((fetchFn.mock.calls[0] as unknown as [string])[0]).toBe("https://tmdb.test/3/tv/1396/external_ids");
  });

  it.each([[{ tvdb_id: null }], [{}], [{ tvdb_id: "5" }], [{ tvdb_id: 0 }], [{ tvdb_id: 1.5 }]])("%j is null", async (body) => {
    expect(await tvdbIdOf(cfg, 1, async () => json(body))).toBeNull();
  });

  it("is undefined when TMDB does not answer", async () => {
    expect(await tvdbIdOf(cfg, 1, async () => json({}, 500))).toBeUndefined();
  });
});
