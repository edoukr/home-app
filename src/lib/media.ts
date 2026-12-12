/**
 * Movie and series requests. The app never talks to Sonarr/Radarr/Plex: a bridge on the
 * home PC polls `GET /api/media/bridge/pending`, adds the requests there, and reports
 * status back with `POST /api/media/bridge/report`.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import type { Db } from "@/lib/db";
import { e2eLoginEnabled } from "@/lib/e2e-login";
import { dateText } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import type { FetchFn } from "@/lib/ha";
import { searchMedia, tmdbConfig, tvdbIdOf, type MediaType, type TmdbConfig } from "@/lib/tmdb";

type Env = Record<string, string | undefined>;

export const STATUSES = ["pending", "sent", "downloading", "ready", "failed"] as const;
export type MediaStatus = (typeof STATUSES)[number];

export type MediaRequest = {
  id: string;
  type: MediaType;
  tmdbId: number;
  tvdbId: number | null;
  title: string;
  year: number | null;
  posterPath: string | null;
  requestedBy: string;
  requestedAt: number;
  status: MediaStatus;
  progress: number | null;
  episodes: number | null;
  message: string;
  updatedAt: number;
};

/** The one document the bridge writes: when it last called, and what the library holds. */
export type BridgeDoc = { id: string; lastSeenAt: number; movieTmdbIds: number[]; seriesTvdbIds: number[] };

export const REQUESTS = "mediaRequests";
export const BRIDGE = "mediaBridge";
export const BRIDGE_ID = "bridge";

/** Longer than this without a call from the bridge, and the page says the PC is offline. */
export const OFFLINE_AFTER_MS = 15 * 60_000;
export const MAX_UPDATES = 200;
export const MAX_LIBRARY = 50_000;
export const MAX_MESSAGE = 200;

/** Which status may follow which. Same status is allowed (progress and episodes move). */
const NEXT: Record<MediaStatus, readonly MediaStatus[]> = {
  pending: ["sent", "downloading", "ready", "failed"],
  sent: ["downloading", "ready", "failed"],
  downloading: ["ready", "failed"],
  ready: [],
  failed: ["sent", "downloading", "ready"],
};

export function canMove(from: MediaStatus, to: MediaStatus): boolean {
  return from === to || NEXT[from].includes(to);
}

export const requestId = (type: MediaType, tmdbId: number): string => `${type}-${tmdbId}`;

export const TYPE_NAMES: Record<MediaType, string> = { movie: "סרט", series: "סדרה" };

/** The line a request shows: "יורד · 45%", "מוכן · 8 פרקים". */
export function statusLabel(r: Pick<MediaRequest, "type" | "status" | "progress" | "episodes" | "message">): string {
  switch (r.status) {
    case "pending":
      return "ממתין למחשב בבית";
    case "sent":
      return "מחפש";
    case "downloading":
      return r.progress === null ? "יורד" : `יורד · ${Math.round(r.progress)}%`;
    case "ready":
      if (r.type === "series" && r.episodes !== null && r.episodes > 0) {
        return r.episodes === 1 ? "מוכן · פרק אחד" : `מוכן · ${r.episodes} פרקים`;
      }
      return "מוכן לצפייה";
    case "failed":
      return r.message ? `לא הצליח · ${r.message}` : "לא הצליח";
  }
}

const clockFmt = new Intl.DateTimeFormat("he-IL", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Jerusalem" });

/** The line above the list when the PC has not called for a while, else null. */
export function offlineLine(lastSeenAt: number | null, now: number): string | null {
  if (lastSeenAt === null) return "המחשב בבית עוד לא התחבר";
  if (now - lastSeenAt <= OFFLINE_AFTER_MS) return null;
  const when = new Date(lastSeenAt);
  const day = todayIso(when);
  const today = todayIso(new Date(now));
  const at = clockFmt.format(when);
  const text = day === today ? `ב-${at}` : `${dateText(day, today)} ב-${at}`;
  return `המחשב בבית לא מחובר (נראה לאחרונה ${text})`;
}

/** Constant-time check of `Authorization: Bearer <MEDIA_BRIDGE_TOKEN>`. False when no real token is set. */
export function bridgeAuthorized(header: string | null, env: Env = process.env): boolean {
  const token = env.MEDIA_BRIDGE_TOKEN?.trim();
  if (!token || token === "unset") return false;
  const m = /^Bearer (.+)$/.exec(header ?? "");
  if (!m) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(m[1].trim()), digest(token));
}

// ---------- the bridge's report ----------

export type ReportUpdate = { id: string; status: Exclude<MediaStatus, "pending">; progress?: number; episodes?: number; message?: string };
export type Report = { updates: ReportUpdate[]; library?: { movieTmdbIds: number[]; seriesTvdbIds: number[] } };

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0;
const isId = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v > 0;

function idList(v: unknown): number[] | null {
  if (!Array.isArray(v) || v.length > MAX_LIBRARY || !v.every(isId)) return null;
  return v as number[];
}

/** Checks the body shape. Anything malformed is refused whole; nothing is half applied. */
export function parseReport(body: unknown): { ok: true; report: Report } | { ok: false; error: string } {
  if (!isObject(body)) return { ok: false, error: "body must be an object" };
  const rawUpdates = body.updates ?? [];
  if (!Array.isArray(rawUpdates) || rawUpdates.length > MAX_UPDATES) return { ok: false, error: "updates must be a list of up to 200" };
  const updates: ReportUpdate[] = [];
  for (const u of rawUpdates) {
    if (!isObject(u) || typeof u.id !== "string" || !u.id) return { ok: false, error: "update needs an id" };
    const status = u.status;
    if (typeof status !== "string" || status === "pending" || !(STATUSES as readonly string[]).includes(status)) {
      return { ok: false, error: "update status is not valid" };
    }
    const update: ReportUpdate = { id: u.id, status: status as ReportUpdate["status"] };
    if (u.progress !== undefined) {
      if (typeof u.progress !== "number" || !(u.progress >= 0 && u.progress <= 100)) return { ok: false, error: "progress must be 0-100" };
      update.progress = u.progress;
    }
    if (u.episodes !== undefined) {
      if (!isCount(u.episodes)) return { ok: false, error: "episodes must be a whole number" };
      update.episodes = u.episodes;
    }
    if (u.message !== undefined) {
      if (typeof u.message !== "string") return { ok: false, error: "message must be text" };
      update.message = u.message.trim().slice(0, MAX_MESSAGE);
    }
    updates.push(update);
  }
  if (body.library === undefined) return { ok: true, report: { updates } };
  if (!isObject(body.library)) return { ok: false, error: "library must be an object" };
  const movieTmdbIds = idList(body.library.movieTmdbIds);
  const seriesTvdbIds = idList(body.library.seriesTvdbIds);
  if (!movieTmdbIds || !seriesTvdbIds) return { ok: false, error: "library lists must be whole-number ids" };
  return { ok: true, report: { updates, library: { movieTmdbIds, seriesTvdbIds } } };
}

async function touchBridge(db: Db, now: number, library?: Report["library"]): Promise<void> {
  const repo = db.repo<BridgeDoc>(BRIDGE);
  const old = await repo.get(BRIDGE_ID);
  await repo.set(BRIDGE_ID, {
    lastSeenAt: now,
    movieTmdbIds: library?.movieTmdbIds ?? old?.movieTmdbIds ?? [],
    seriesTvdbIds: library?.seriesTvdbIds ?? old?.seriesTvdbIds ?? [],
  });
}

/** What the bridge should add: requests still `pending`, oldest first. Counts as a sign of life. */
export async function bridgePending(db: Db, now: number): Promise<Pick<MediaRequest, "id" | "type" | "tmdbId" | "tvdbId" | "title" | "year">[]> {
  await touchBridge(db, now);
  const rows = await db.repo<MediaRequest>(REQUESTS).list({ where: [{ field: "status", op: "==", value: "pending" }] });
  return rows
    .sort((a, b) => a.requestedAt - b.requestedAt)
    .map(({ id, type, tmdbId, tvdbId, title, year }) => ({ id, type, tmdbId, tvdbId, title, year }));
}

/** Requests the bridge should already be following: `sent` or `downloading`. After a restart it re-finds them. */
export async function bridgeActive(db: Db): Promise<Pick<MediaRequest, "id" | "type" | "tmdbId" | "tvdbId">[]> {
  const rows = await db.repo<MediaRequest>(REQUESTS).list();
  return rows
    .filter((r) => r.status === "sent" || r.status === "downloading")
    .sort((a, b) => a.requestedAt - b.requestedAt)
    .map(({ id, type, tmdbId, tvdbId }) => ({ id, type, tmdbId, tvdbId }));
}

/** Applies a checked report. Unknown ids and invalid status changes are skipped, never deleted. */
export async function applyReport(db: Db, report: Report, now: number): Promise<{ applied: number; skipped: number }> {
  const repo = db.repo<MediaRequest>(REQUESTS);
  let applied = 0;
  let skipped = 0;
  for (const u of report.updates) {
    const done = await repo.mutate(u.id, (doc) => {
      if (!canMove(doc.status, u.status)) return undefined;
      const patch: Partial<Omit<MediaRequest, "id">> = { status: u.status, updatedAt: now };
      patch.progress = u.status === "ready" ? 100 : (u.progress ?? (u.status === "downloading" ? doc.progress : null));
      patch.episodes = u.episodes ?? doc.episodes;
      patch.message = u.message ?? (u.status === "failed" ? doc.message : "");
      return patch;
    });
    // `mutate` gives the doc after the change; a skipped one still has an old status.
    if (done && done.updatedAt === now && done.status === u.status) applied++;
    else skipped++;
  }
  await touchBridge(db, now, report.library);
  return { applied, skipped };
}

// ---------- asking for a title ----------

export type RequestInput = { type: MediaType; tmdbId: number; title: string; year: number | null; posterPath: string | null };

/** Reads the request form. Null when anything is off. */
export function parseRequestInput(form: { get(name: string): unknown }): RequestInput | null {
  const type = form.get("type");
  if (type !== "movie" && type !== "series") return null;
  const tmdbId = Number(form.get("tmdbId"));
  if (!isId(tmdbId)) return null;
  const title = String(form.get("title") ?? "").trim().slice(0, 200);
  if (!title) return null;
  const yearRaw = String(form.get("year") ?? "").trim();
  const year = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;
  const poster = String(form.get("posterPath") ?? "");
  const posterPath = /^\/[\w.-]{1,100}$/.test(poster) ? poster : null;
  return { type, tmdbId, title, year, posterPath };
}

export type RequestResult = { ok: true; created: boolean } | { ok: false; reason: "tmdb" };

/**
 * Creates the request unless the same title is already asked for. A series needs its TVDB id
 * (Sonarr adds by it): when TMDB cannot answer nothing is saved; when TMDB has none the row
 * is saved as `failed` so the page says so instead of waiting forever.
 */
export async function requestMedia(
  db: Db,
  input: RequestInput,
  ctx: { user: string; now: number; cfg: TmdbConfig | null; fetchFn?: FetchFn },
): Promise<RequestResult> {
  const repo = db.repo<MediaRequest>(REQUESTS);
  const id = requestId(input.type, input.tmdbId);
  if (await repo.get(id)) return { ok: true, created: false };
  let tvdbId: number | null = null;
  if (input.type === "series") {
    if (!ctx.cfg) return { ok: false, reason: "tmdb" };
    const found = await tvdbIdOf(ctx.cfg, input.tmdbId, ctx.fetchFn);
    if (found === undefined) return { ok: false, reason: "tmdb" };
    tvdbId = found;
  }
  const missing = input.type === "series" && tvdbId === null;
  await repo.set(id, {
    ...input,
    tvdbId,
    requestedBy: ctx.user,
    requestedAt: ctx.now,
    status: missing ? "failed" : "pending",
    progress: null,
    episodes: null,
    message: missing ? "אין מזהה TVDB לסדרה" : "",
    updatedAt: ctx.now,
  });
  return { ok: true, created: true };
}

// ---------- the page ----------

export type SearchRow = {
  type: MediaType;
  tmdbId: number;
  title: string;
  year: number | null;
  posterPath: string | null;
  state: "have" | "requested" | "can-request";
};

export type RequestRow = {
  id: string;
  type: MediaType;
  title: string;
  year: number | null;
  posterPath: string | null;
  when: string;
  status: MediaStatus;
  label: string;
};

export type MediaView = {
  offline: string | null;
  search: "off" | "idle" | "error" | { query: string; rows: SearchRow[] };
  requests: RequestRow[];
  imageBase: string | null;
};

const DEFAULT_IMAGE_BASE = "https://image.tmdb.org/t/p/w92";

/** Already in the library: movies by TMDB id; a series by the TVDB id its request carries. */
export function searchState(
  r: { type: MediaType; tmdbId: number },
  requests: Map<string, MediaRequest>,
  library: Pick<BridgeDoc, "movieTmdbIds" | "seriesTvdbIds">,
): SearchRow["state"] {
  const asked = requests.get(requestId(r.type, r.tmdbId));
  const have = r.type === "movie" ? library.movieTmdbIds.includes(r.tmdbId) : asked?.tvdbId != null && library.seriesTvdbIds.includes(asked.tvdbId);
  if (have) return "have";
  return asked ? "requested" : "can-request";
}

export async function loadMedia(
  db: Db,
  query: string,
  opts: { now?: number; env?: Env; fetchFn?: FetchFn } = {},
): Promise<MediaView> {
  const now = opts.now ?? Date.now();
  const cfg = tmdbConfig(opts.env);
  const all = await db.repo<MediaRequest>(REQUESTS).list();
  const bridge = await db.repo<BridgeDoc>(BRIDGE).get(BRIDGE_ID);
  const library = { movieTmdbIds: bridge?.movieTmdbIds ?? [], seriesTvdbIds: bridge?.seriesTvdbIds ?? [] };
  const today = todayIso(new Date(now));

  const requests: RequestRow[] = [...all]
    .sort((a, b) => b.requestedAt - a.requestedAt)
    .map((r) => ({
      id: r.id,
      type: r.type,
      title: r.title,
      year: r.year,
      posterPath: r.posterPath,
      when: dateText(todayIso(new Date(r.requestedAt)), today),
      status: r.status,
      label: statusLabel(r),
    }));

  let search: MediaView["search"] = "off";
  const q = query.trim();
  if (cfg) {
    if (!q) search = "idle";
    else {
      const found = await searchMedia(cfg, q, opts.fetchFn);
      if (!found.ok) search = "error";
      else {
        const byId = new Map(all.map((r) => [r.id, r]));
        search = { query: q, rows: found.results.map((r) => ({ ...r, state: searchState(r, byId, library) })) };
      }
    }
  }
  return { offline: offlineLine(bridge?.lastSeenAt ?? null, now), search, requests, imageBase: cfg?.imageBase ?? DEFAULT_IMAGE_BASE };
}

/** "Now" for the page. Only the e2e server honors `?now=<ms>`, so a test can look 20 minutes ahead. */
export function pageNow(param: unknown, env: Env = process.env, clock: () => number = Date.now): number {
  const ms = typeof param === "string" && /^\d{10,15}$/.test(param) ? Number(param) : null;
  return ms !== null && e2eLoginEnabled(env) ? ms : clock();
}

// ---------- the two bridge endpoints, as plain functions (the routes only pass things in) ----------

export type BridgeAnswer = { status: number; body: unknown };

const UNAUTHORIZED: BridgeAnswer = { status: 401, body: { error: "unauthorized" } };

export async function bridgePendingAnswer(header: string | null, db: Db, now: number, env: Env = process.env): Promise<BridgeAnswer> {
  if (!bridgeAuthorized(header, env)) return UNAUTHORIZED;
  return { status: 200, body: { requests: await bridgePending(db, now), active: await bridgeActive(db) } };
}

export async function bridgeReportAnswer(header: string | null, raw: unknown, db: Db, now: number, env: Env = process.env): Promise<BridgeAnswer> {
  if (!bridgeAuthorized(header, env)) return UNAUTHORIZED;
  const parsed = parseReport(raw);
  if (!parsed.ok) return { status: 400, body: { error: parsed.error } };
  return { status: 200, body: { ok: true, ...(await applyReport(db, parsed.report, now)) } };
}
