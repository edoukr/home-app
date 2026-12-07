import type { Db } from "@/lib/db";
import { PERIOD_SECONDS, type Period } from "@/lib/monitoring";

export const USAGE_COLLECTION = "usage-events";
export const USAGE_KEEP_DAYS = 90;
export const USAGE_PRUNE_BATCH = 20;
/** Most batches read per list. */
export const USAGE_MAX_READ = 2000;
/** Most events accepted in one batch. */
export const MAX_BATCH = 25;
export const MAX_USAGE_PATH = 120;
export const MAX_TAP_NAME = 60;
/** Leaving a page by back within this time looks like confusion. */
export const QUICK_BACK_MS = 5000;
export const TOP_PAGES = 5;
export const TOP_FLOWS = 10;
export const TOP_QUICK_BACKS = 5;

const DAY_MS = 86_400_000;
/** The only query values we keep. */
const KEPT_PARAMS = ["day", "period"] as const;

export type UsageEvent =
  | { t: "view"; path: string; from: string; at: number }
  | { t: "tap"; name: string; href: string; at: number }
  | { t: "back"; from: string; to: string; after: number; at: number }
  /** Something was added. `ms` is the time from opening the add screen to a saved add. Written by the server only. */
  | { t: "add"; kind: AddKind; ms: number; at: number };

export const ADD_KINDS = ["expense", "item"] as const;
export type AddKind = (typeof ADD_KINDS)[number];
/** An add screen left open longer than this is not a measure of speed. */
export const MAX_ADD_MS = 3_600_000;

/** One stored batch. `at` (ISO) is a single field so reads need no composite index. */
export type UsageBatch = { id: string; user: string; at: string; events: UsageEvent[] };

/** A path with ids folded. The query is dropped except day and period. "" when it is not a path. */
export function cleanUsagePath(raw: unknown): string {
  if (typeof raw !== "string") return "";
  const [beforeHash] = raw.split("#");
  const [rawPath, query = ""] = beforeHash.split("?");
  const path = rawPath.trim();
  if (!path.startsWith("/")) return "";
  const folded = path
    .split("/")
    .map((s) => (/^\d+$/.test(s) || (s.length >= 12 && /\d/.test(s)) ? ":id" : s))
    .join("/");
  const params = new URLSearchParams(query);
  const kept: string[] = [];
  for (const key of KEPT_PARAMS) {
    const value = params.get(key);
    if (value && /^[\w-]{1,20}$/.test(value)) kept.push(`${key}=${value}`);
  }
  return (kept.length ? `${folded}?${kept.join("&")}` : folded).slice(0, MAX_USAGE_PATH);
}

/** The visible name of a tapped element: one line, at most MAX_TAP_NAME characters. */
export function cleanTapName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_TAP_NAME);
}

function cleanMs(raw: unknown): number {
  return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? Math.round(raw) : 0;
}

/** Check one posted event. undefined when it is not valid. Extra fields are dropped. */
export function parseEvent(raw: unknown, nowMs: number): UsageEvent | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  // A device clock far from ours is not trusted.
  const at = typeof r.at === "number" && Math.abs(r.at - nowMs) < DAY_MS ? Math.round(r.at) : nowMs;
  if (r.t === "view") {
    const path = cleanUsagePath(r.path);
    return path ? { t: "view", path, from: cleanUsagePath(r.from), at } : undefined;
  }
  if (r.t === "tap") {
    const name = cleanTapName(r.name);
    return name ? { t: "tap", name, href: cleanUsagePath(r.href), at } : undefined;
  }
  if (r.t === "back") {
    const from = cleanUsagePath(r.from);
    const to = cleanUsagePath(r.to);
    return from && to ? { t: "back", from, to, after: cleanMs(r.after), at } : undefined;
  }
  return undefined;
}

/** True when a posted body is a usage batch rather than a single metric. */
export function isUsageBody(raw: unknown): raw is { events: unknown } {
  return typeof raw === "object" && raw !== null && "events" in raw;
}

/** The valid events of a posted batch (at most MAX_BATCH). undefined when there are none. */
export function parseBatch(raw: unknown, nowMs: number): UsageEvent[] | undefined {
  if (!isUsageBody(raw) || !Array.isArray(raw.events)) return undefined;
  const events = raw.events
    .slice(0, MAX_BATCH)
    .map((e) => parseEvent(e, nowMs))
    .filter((e): e is UsageEvent => e !== undefined);
  return events.length ? events : undefined;
}

/** The open-to-saved time posted by an add form: whole ms, or undefined when missing or not believable. */
export function cleanAddMs(raw: unknown): number | undefined {
  const n = typeof raw === "string" && raw.trim() !== "" ? Number(raw) : raw;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 && n <= MAX_ADD_MS ? Math.round(n) : undefined;
}

/** Record that something was added, with the time it took. Nothing is stored when the time is missing. */
export async function recordAdd(db: Db, kind: AddKind, rawMs: unknown, user: string, now: Date): Promise<void> {
  const ms = cleanAddMs(rawMs);
  if (ms === undefined) return;
  await recordUsage(db, [{ t: "add", kind, ms, at: now.getTime() }], user, now);
}

/** Store one batch and drop at most USAGE_PRUNE_BATCH older than USAGE_KEEP_DAYS. Never throws. */
export async function recordUsage(db: Db, events: UsageEvent[], user: string, now: Date): Promise<void> {
  try {
    const repo = db.repo<UsageBatch>(USAGE_COLLECTION);
    await repo.create({ user, at: now.toISOString(), events });
    const cutoff = new Date(now.getTime() - USAGE_KEEP_DAYS * DAY_MS).toISOString();
    const old = await repo.list({ where: [{ field: "at", op: "<", value: cutoff }], orderBy: { field: "at" }, limit: USAGE_PRUNE_BATCH });
    for (const doc of old) await repo.delete(doc.id);
  } catch (err) {
    console.error("usage-events: could not write", err instanceof Error ? err.name : "unknown");
  }
}

export type PageCount = { page: string; count: number };
export type FlowCount = { from: string; to: string; count: number };
export type PersonUsage = {
  user: string;
  views: number;
  taps: number;
  backs: number;
  topPages: PageCount[];
  flows: FlowCount[];
};
export type UsageSummary = { people: PersonUsage[]; quickBacks: PageCount[] };

type Counted<K> = { key: K; count: number };

function top<K>(counts: Map<string, Counted<K>>, n: number): Counted<K>[] {
  return [...counts.entries()]
    .sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([, v]) => v);
}

function bump<K>(map: Map<string, Counted<K>>, id: string, key: K) {
  const entry = map.get(id);
  if (entry) entry.count++;
  else map.set(id, { key, count: 1 });
}

type Acc = {
  views: number;
  taps: number;
  backs: number;
  pages: Map<string, Counted<string>>;
  flows: Map<string, Counted<[string, string]>>;
};

/** Counts per person for events inside the period, plus the pages people quickly back out of. */
export function buildUsage(batches: readonly UsageBatch[], period: Period, now: Date): UsageSummary {
  const since = now.getTime() - PERIOD_SECONDS[period].total * 1000;
  const byUser = new Map<string, Acc>();
  const quick = new Map<string, Counted<string>>();
  for (const batch of batches) {
    const acc: Acc = byUser.get(batch.user) ?? { views: 0, taps: 0, backs: 0, pages: new Map(), flows: new Map() };
    byUser.set(batch.user, acc);
    for (const e of batch.events) {
      if (e.at < since) continue;
      if (e.t === "view") {
        acc.views++;
        bump(acc.pages, e.path, e.path);
        if (e.from) bump(acc.flows, `${e.from}\n${e.path}`, [e.from, e.path]);
      } else if (e.t === "tap") {
        acc.taps++;
      } else if (e.t === "back") {
        acc.backs++;
        if (e.after <= QUICK_BACK_MS) bump(quick, e.from, e.from);
      }
    }
  }
  const people = [...byUser.entries()]
    .filter(([, a]) => a.views + a.taps + a.backs > 0)
    .map(([user, a]): PersonUsage => ({
      user,
      views: a.views,
      taps: a.taps,
      backs: a.backs,
      topPages: top(a.pages, TOP_PAGES).map((p) => ({ page: p.key, count: p.count })),
      flows: top(a.flows, TOP_FLOWS).map((f) => ({ from: f.key[0], to: f.key[1], count: f.count })),
    }))
    .sort((a, b) => b.views - a.views || a.user.localeCompare(b.user));
  return { people, quickBacks: top(quick, TOP_QUICK_BACKS).map((p) => ({ page: p.key, count: p.count })) };
}

/** Read the batches of the period (one range filter on `at`, no index) and summarise them. */
export async function loadUsageSummary(db: Db, period: Period, now: Date = new Date()): Promise<UsageSummary> {
  const since = new Date(now.getTime() - PERIOD_SECONDS[period].total * 1000).toISOString();
  const batches = await db.repo<UsageBatch>(USAGE_COLLECTION).list({
    where: [{ field: "at", op: ">=", value: since }],
    orderBy: { field: "at", direction: "desc" },
    limit: USAGE_MAX_READ,
  });
  return buildUsage(batches, period, now);
}
