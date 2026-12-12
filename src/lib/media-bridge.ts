/**
 * The home PC bridge: moves media requests from the app to Sonarr/Radarr.
 * Outbound only. It only adds; it never deletes or changes what is already there.
 * Self-contained (no `@/` imports) so `scripts/media-bridge.ts` runs it directly with Node.
 */

export type BridgeFetch = (url: string, init?: RequestInit) => Promise<Response>;

export type ArrConfig = { url: string; apiKey: string; rootFolder: string; qualityProfileId: number };
export type BridgeConfig = { appUrl: string; token: string; sonarr: ArrConfig; radarr: ArrConfig };

export const LIBRARY_EVERY_MS = 10 * 60_000;
export const ROUND_EVERY_MS = 60_000;
const TIMEOUT_MS = 15_000;

const REQUIRED = [
  "APP_URL",
  "MEDIA_BRIDGE_TOKEN",
  "SONARR_URL",
  "SONARR_API_KEY",
  "SONARR_ROOT_FOLDER",
  "SONARR_QUALITY_PROFILE_ID",
  "RADARR_URL",
  "RADARR_API_KEY",
  "RADARR_ROOT_FOLDER",
  "RADARR_QUALITY_PROFILE_ID",
] as const;

const trimUrl = (s: string) => s.trim().replace(/\/+$/, "");

/** Reads the env. Lists every missing or bad name at once. */
export function readConfig(env: Record<string, string | undefined>): { ok: true; config: BridgeConfig } | { ok: false; problems: string[] } {
  const v = (k: (typeof REQUIRED)[number]) => (env[k] ?? "").trim();
  const problems: string[] = REQUIRED.filter((k) => !v(k));
  for (const k of ["SONARR_QUALITY_PROFILE_ID", "RADARR_QUALITY_PROFILE_ID"] as const) {
    if (v(k) && !/^\d+$/.test(v(k))) problems.push(k);
  }
  if (problems.length) return { ok: false, problems };
  const arr = (p: "SONARR" | "RADARR"): ArrConfig => ({
    url: trimUrl(v(`${p}_URL`)),
    apiKey: v(`${p}_API_KEY`),
    rootFolder: v(`${p}_ROOT_FOLDER`),
    qualityProfileId: Number(v(`${p}_QUALITY_PROFILE_ID`)),
  });
  return { ok: true, config: { appUrl: trimUrl(v("APP_URL")), token: v("MEDIA_BRIDGE_TOKEN"), sonarr: arr("SONARR"), radarr: arr("RADARR") } };
}

/** The app said 401: the token is wrong. The runner stops. */
export class BridgeAuthError extends Error {}
/** Something could not be reached or answered with an error. Try again next round. */
export class BridgeRetry extends Error {}

type Kind = "movie" | "series";
type Pending = { id: string; type: Kind; tmdbId: number; tvdbId: number | null; title: string };
type Update = { id: string; status: "sent" | "downloading" | "ready" | "failed"; progress?: number; episodes?: number; message?: string };
type Json = Record<string, unknown>;
type Tracked = { kind: Kind; arrId: number };
type Library = { movieTmdbIds: number[]; seriesTvdbIds: number[] };

/** What the bridge remembers between rounds (memory only). */
export type BridgeState = { tracked: Map<string, Tracked>; reported: Map<string, string>; libraryAt: number | null };
export const newState = (): BridgeState => ({ tracked: new Map(), reported: new Map(), libraryAt: null });

export type BridgeCtx = { cfg: BridgeConfig; fetchFn: BridgeFetch; log: (line: string) => void; now: () => number };

const NOT_FOUND_MESSAGE = "לא נמצא ב-Sonarr/Radarr";
const REMOVED_MESSAGE = "הוסר מהמחשב בבית";

async function call(ctx: BridgeCtx, url: string, method: string, headers: Record<string, string>, body: unknown): Promise<Response> {
  try {
    return await ctx.fetchFn(url, {
      method,
      headers: body === undefined ? headers : { ...headers, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    throw new BridgeRetry(`${url.split("?")[0]}: ${e instanceof Error ? e.message : String(e)}`);
  }
}

const readJson = (res: Response, what: string): Promise<unknown> =>
  res.json().catch(() => {
    throw new BridgeRetry(`${what} sent bad JSON`);
  });

/** Sonarr/Radarr call. `null` means 404 (not found); other errors retry later. */
async function arr(ctx: BridgeCtx, kind: Kind, path: string, body?: unknown): Promise<unknown> {
  const c = kind === "series" ? ctx.cfg.sonarr : ctx.cfg.radarr;
  const res = await call(ctx, `${c.url}${path}`, body === undefined ? "GET" : "POST", { "x-api-key": c.apiKey }, body);
  if (res.status === 404) return null;
  if (!res.ok) throw new BridgeRetry(`${kind === "series" ? "Sonarr" : "Radarr"} ${path.split("?")[0]} answered ${res.status}`);
  return readJson(res, path.split("?")[0]);
}

async function app(ctx: BridgeCtx, path: string, body?: unknown): Promise<unknown> {
  const res = await call(ctx, `${ctx.cfg.appUrl}${path}`, body === undefined ? "GET" : "POST", { authorization: `Bearer ${ctx.cfg.token}` }, body);
  if (res.status === 401) throw new BridgeAuthError("the app refused the token (401)");
  if (!res.ok) throw new BridgeRetry(`app ${path} answered ${res.status}`);
  return readJson(res, path);
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? (v as Json) : {});
const list = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);

/** Download progress (0-100) of one title from the queue, or null when nothing of it is downloading. */
function queueProgress(queue: Json[], kind: Kind, arrId: number): number | null {
  const field = kind === "movie" ? "movieId" : "seriesId";
  const mine = queue.filter((q) => q[field] === arrId);
  if (!mine.length) return null;
  const size = mine.reduce((s, q) => s + (num(q.size) ?? 0), 0);
  const left = mine.reduce((s, q) => s + (num(q.sizeleft) ?? 0), 0);
  return size > 0 ? Math.max(0, Math.min(100, Math.round(((size - left) / size) * 100))) : 0;
}

async function queueOf(ctx: BridgeCtx, kind: Kind): Promise<Json[]> {
  return list(obj(await arr(ctx, kind, "/api/v3/queue?page=1&pageSize=200")).records);
}

/** The status of a title that is in Sonarr/Radarr. A movie with a file is ready; a series with files and nothing downloading is ready. */
async function statusOf(ctx: BridgeCtx, t: Tracked, id: string, queue: Json[]): Promise<Update> {
  const doc = obj(await arr(ctx, t.kind, `/api/v3/${t.kind}/${t.arrId}`));
  const progress = queueProgress(queue, t.kind, t.arrId);
  if (t.kind === "movie" && doc.hasFile === true) return { id, status: "ready" };
  const files = num(obj(doc.statistics).episodeFileCount) ?? 0;
  if (t.kind === "series" && progress === null && files > 0) return { id, status: "ready", episodes: files };
  return progress === null ? { id, status: "sent" } : { id, status: "downloading", progress };
}

type Added = { arrId: number; added: boolean } | { failed: string };

/** Looks the title up, adds it when it is not there, and returns its id in Sonarr/Radarr. */
async function addOne(ctx: BridgeCtx, p: Pending): Promise<Added> {
  const isSeries = p.type === "series";
  if (isSeries && p.tvdbId === null) return { failed: NOT_FOUND_MESSAGE };
  const hit = isSeries
    ? list(await arr(ctx, "series", `/api/v3/series/lookup?term=tvdb:${p.tvdbId}`))[0]
    : obj(await arr(ctx, "movie", `/api/v3/movie/lookup/tmdb?tmdbId=${p.tmdbId}`));
  if (!hit || num(isSeries ? hit.tvdbId : hit.tmdbId) === null) return { failed: NOT_FOUND_MESSAGE };
  const have = num(hit.id);
  if (have) return { arrId: have, added: false };
  const body = isSeries
    ? {
        ...hit,
        qualityProfileId: ctx.cfg.sonarr.qualityProfileId,
        rootFolderPath: ctx.cfg.sonarr.rootFolder,
        monitored: true,
        seasonFolder: true,
        seasons: list(hit.seasons).map((s) => ({ ...s, monitored: true })),
        addOptions: { searchForMissingEpisodes: true },
      }
    : {
        ...hit,
        qualityProfileId: ctx.cfg.radarr.qualityProfileId,
        rootFolderPath: ctx.cfg.radarr.rootFolder,
        monitored: true,
        addOptions: { searchForMovie: true },
      };
  const arrId = num(obj(await arr(ctx, p.type, isSeries ? "/api/v3/series" : "/api/v3/movie", body)).id);
  if (!arrId) throw new BridgeRetry(`${isSeries ? "Sonarr" : "Radarr"} added "${p.title}" but sent no id`);
  return { arrId, added: true };
}

function parsePending(raw: unknown): Pending[] {
  return list(obj(raw).requests).flatMap((r) =>
    typeof r.id === "string" && (r.type === "movie" || r.type === "series") && num(r.tmdbId) !== null
      ? [{ id: r.id, type: r.type, tmdbId: r.tmdbId as number, tvdbId: num(r.tvdbId), title: typeof r.title === "string" ? r.title : r.id }]
      : [],
  );
}

type Active = { id: string; type: Kind; tmdbId: number; tvdbId: number | null };

function parseActive(raw: unknown): Active[] {
  return list(obj(raw).active).flatMap((r) =>
    typeof r.id === "string" && (r.type === "movie" || r.type === "series") && num(r.tmdbId) !== null
      ? [{ id: r.id, type: r.type, tmdbId: r.tmdbId as number, tvdbId: num(r.tvdbId) }]
      : [],
  );
}

/** Finds a title that is already in Sonarr/Radarr (never adds). Returns its id, or null when it is gone. */
async function findOne(ctx: BridgeCtx, a: Active): Promise<number | null> {
  if (a.type === "series") {
    if (a.tvdbId === null) return null;
    return num(list(await arr(ctx, "series", `/api/v3/series/lookup?term=tvdb:${a.tvdbId}`))[0]?.id) || null;
  }
  return num(obj(await arr(ctx, "movie", `/api/v3/movie/lookup/tmdb?tmdbId=${a.tmdbId}`)).id) || null;
}

async function libraryLists(ctx: BridgeCtx): Promise<Library> {
  const ids = (rows: Json[], field: string) => rows.map((r) => num(r[field])).filter((n): n is number => n !== null && Number.isInteger(n) && n > 0);
  return {
    movieTmdbIds: ids(list(await arr(ctx, "movie", "/api/v3/movie")), "tmdbId"),
    seriesTvdbIds: ids(list(await arr(ctx, "series", "/api/v3/series")), "tvdbId"),
  };
}

/** Runs one Sonarr/Radarr step; any error is logged and the step is tried again next round. */
async function tolerant<T>(ctx: BridgeCtx, what: string, step: () => Promise<T>): Promise<T | undefined> {
  try {
    return await step();
  } catch (e) {
    ctx.log(`retry later ${what}: ${(e as Error).message}`);
    return undefined;
  }
}

/**
 * One round. Throws `BridgeAuthError` when the app says 401 (stop) and `BridgeRetry` when the app
 * cannot be reached (try next round). Sonarr/Radarr trouble is logged and retried, never `failed`.
 */
export async function runRound(state: BridgeState, ctx: BridgeCtx): Promise<void> {
  const answer = await app(ctx, "/api/media/bridge/pending");
  const pending = parsePending(answer);
  const updates: Update[] = [];
  const handled = new Set<string>();

  for (const p of pending) {
    await tolerant(ctx, `${p.type} "${p.title}"`, async () => {
      const r = await addOne(ctx, p);
      if ("failed" in r) {
        updates.push({ id: p.id, status: "failed", message: r.failed });
        ctx.log(`failed ${p.type} "${p.title}": ${r.failed}`);
        return;
      }
      ctx.log(`${r.added ? "added" : "found"} ${p.type} "${p.title}"`);
      const t: Tracked = { kind: p.type, arrId: r.arrId };
      state.tracked.set(p.id, t);
      handled.add(p.id);
      updates.push(await statusOf(ctx, t, p.id, await queueOf(ctx, p.type)));
    });
  }

  // Requests the app says are in progress but this bridge does not know (it restarted): find them again.
  for (const a of parseActive(answer)) {
    if (state.tracked.has(a.id) || handled.has(a.id) || pending.some((p) => p.id === a.id)) continue;
    await tolerant(ctx, `${a.type} ${a.id}`, async () => {
      const arrId = await findOne(ctx, a);
      if (arrId === null) {
        updates.push({ id: a.id, status: "failed", message: REMOVED_MESSAGE });
        ctx.log(`failed ${a.type} ${a.id}: ${REMOVED_MESSAGE}`);
        return;
      }
      state.tracked.set(a.id, { kind: a.type, arrId });
      ctx.log(`following again ${a.type} ${a.id}`);
    });
  }

  // Titles added or found earlier and not ready yet: follow their download.
  const queues = new Map<Kind, Json[]>();
  for (const [id, t] of [...state.tracked]) {
    if (handled.has(id)) continue;
    await tolerant(ctx, `status of ${id}`, async () => {
      if (!queues.has(t.kind)) queues.set(t.kind, await queueOf(ctx, t.kind));
      updates.push(await statusOf(ctx, t, id, queues.get(t.kind)!));
    });
  }

  const fresh = updates.filter((u) => state.reported.get(u.id) !== JSON.stringify(u));
  const now = ctx.now();
  const due = state.libraryAt === null || now - state.libraryAt >= LIBRARY_EVERY_MS;
  const library = due ? await tolerant(ctx, "library lists", () => libraryLists(ctx)) : undefined;
  if (!fresh.length && !library) return;

  await app(ctx, "/api/media/bridge/report", { updates: fresh, ...(library ? { library } : {}) });
  for (const u of fresh) {
    state.reported.set(u.id, JSON.stringify(u));
    ctx.log(`reported ${u.id}: ${u.status}${u.progress === undefined ? "" : ` ${u.progress}%`}`);
    if (u.status === "ready" || u.status === "failed") state.tracked.delete(u.id);
  }
  if (library) {
    state.libraryAt = now;
    ctx.log(`reported library: ${library.movieTmdbIds.length} movies, ${library.seriesTvdbIds.length} series`);
  }
}
