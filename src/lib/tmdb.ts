/**
 * TMDB client (free). Search for movies and series, and the TVDB id Sonarr needs.
 * Auth is the "API Read Access Token" in a header, never a key in the URL.
 */
import type { FetchFn } from "@/lib/ha";

type Env = Record<string, string | undefined>;

export type TmdbConfig = { token: string; base: string; imageBase: string };

export type MediaType = "movie" | "series";

export type TmdbResult = {
  type: MediaType;
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
};

export const TMDB_TIMEOUT_MS = 8000;

/** Null until a real token is set (Terraform keeps "unset" there until then). */
export function tmdbConfig(env: Env = process.env): TmdbConfig | null {
  const token = env.TMDB_TOKEN?.trim();
  if (!token || token === "unset") return null;
  return {
    token,
    base: (env.TMDB_API_BASE?.trim() || "https://api.themoviedb.org/3").replace(/\/+$/, ""),
    imageBase: (env.TMDB_IMAGE_BASE?.trim() || "https://image.tmdb.org/t/p/w92").replace(/\/+$/, ""),
  };
}

/** Poster address for a stored path, or null when there is no poster. */
export function posterUrl(cfg: Pick<TmdbConfig, "imageBase">, path: string | null | undefined): string | null {
  return path && path.startsWith("/") ? `${cfg.imageBase}${path}` : null;
}

async function getJson(cfg: TmdbConfig, path: string, fetchFn: FetchFn): Promise<unknown | undefined> {
  try {
    const res = await fetchFn(`${cfg.base}${path}`, {
      method: "GET",
      headers: { authorization: `Bearer ${cfg.token}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(TMDB_TIMEOUT_MS),
    });
    if (!res.ok) return undefined;
    return await res.json();
  } catch {
    return undefined;
  }
}

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

function yearOf(v: unknown): number | null {
  const m = /^(\d{4})/.exec(text(v));
  return m ? Number(m[1]) : null;
}

function toResult(raw: unknown): TmdbResult | null {
  const r = raw as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return null;
  const id = r.id;
  if (typeof id !== "number" || !Number.isInteger(id) || id <= 0) return null;
  const poster = typeof r.poster_path === "string" && r.poster_path.startsWith("/") ? r.poster_path : null;
  if (r.media_type === "movie") {
    const title = text(r.title) || text(r.original_title);
    if (!title) return null;
    return { type: "movie", tmdbId: id, title, year: yearOf(r.release_date), posterPath: poster };
  }
  if (r.media_type === "tv") {
    const title = text(r.name) || text(r.original_name);
    if (!title) return null;
    return { type: "series", tmdbId: id, title, year: yearOf(r.first_air_date), posterPath: poster };
  }
  return null;
}

/** Movies and series matching the words, Hebrew titles first. `ok: false` when TMDB is down. */
export async function searchMedia(
  cfg: TmdbConfig,
  query: string,
  fetchFn: FetchFn = fetch,
): Promise<{ ok: true; results: TmdbResult[] } | { ok: false }> {
  const q = query.trim();
  if (!q) return { ok: true, results: [] };
  const params = new URLSearchParams({ query: q, language: "he-IL", include_adult: "false", page: "1" });
  const body = (await getJson(cfg, `/search/multi?${params}`, fetchFn)) as { results?: unknown } | undefined;
  if (!body || !Array.isArray(body.results)) return { ok: false };
  const results = body.results.map(toResult).filter((r): r is TmdbResult => r !== null);
  return { ok: true, results: results.slice(0, 12) };
}

/** The TVDB id of a series. `null` when TMDB has none; `undefined` when TMDB did not answer. */
export async function tvdbIdOf(cfg: TmdbConfig, tmdbId: number, fetchFn: FetchFn = fetch): Promise<number | null | undefined> {
  const body = (await getJson(cfg, `/tv/${tmdbId}/external_ids`, fetchFn)) as { tvdb_id?: unknown } | undefined;
  if (!body) return undefined;
  const id = body.tvdb_id;
  return typeof id === "number" && Number.isInteger(id) && id > 0 ? id : null;
}
