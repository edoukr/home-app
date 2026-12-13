import type { Db } from "@/lib/db";
import { userName, type User } from "@/lib/users";
import { runTimeText } from "@/lib/sync-log";
import { isUsageBody, parseBatch, recordUsage } from "@/lib/usage-events";

export const COLLECTION = "web-metrics";
export const KEEP_DAYS = 14;
export const PRUNE_BATCH = 20;
/** Most documents read per list. */
export const MAX_READ = 2000;
export const MAX_ERRORS_SHOWN = 20;
export const MAX_MESSAGE = 200;
export const MAX_PAGE = 100;
/** Most reports one person may send per window. */
export const RATE_LIMIT = 60;
export const RATE_WINDOW_MS = 60_000;

const DAY_MS = 86_400_000;

export const VITALS = ["LCP", "INP", "CLS", "TTFB"] as const;
export type VitalName = (typeof VITALS)[number];
export type MetricType = VitalName | "error";

/** One stored report. `type` is a single field so reads need no composite index. */
export type WebMetric = {
  id: string;
  type: MetricType;
  /** Vital value (ms, CLS is unitless). 0 for errors. */
  value: number;
  /** Short error text. "" for vitals. */
  message: string;
  /** Path only: no query string, ids folded. */
  page: string;
  /** First name or the part of the email before "@". */
  user: string;
  /** ISO time. */
  at: string;
};

/** A path without query or hash, ids folded to ":id", shortened. */
export function cleanPage(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const path = raw.split(/[?#]/)[0].trim();
  if (!path.startsWith("/")) return "/";
  const folded = path
    .split("/")
    .map((s) => (/^\d+$/.test(s) || (s.length >= 12 && /\d/.test(s)) ? ":id" : s))
    .join("/");
  return folded.slice(0, MAX_PAGE);
}

/** One line, at most MAX_MESSAGE characters. */
export function cleanMessage(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replace(/\s+/g, " ").trim().slice(0, MAX_MESSAGE);
}

/** A short name, never an email address. */
export function userLabel(email: string): string {
  return email.split("@")[0].slice(0, 20);
}

/** Stored short label -> the app display name, for everyone in `users`. Unknown labels stay as stored. */
export async function loadLabelNames(db: Db): Promise<(label: string) => string> {
  const names = new Map<string, string>();
  for (const u of await db.repo<User>("users").list()) {
    const label = userLabel(u.id);
    if (!names.has(label)) names.set(label, userName(u));
  }
  return (label) => names.get(label) ?? label;
}

export type Report = { type: MetricType; value: number; message: string; page: string };

/** Check and trim a posted body. undefined when it is not a valid report. Extra fields are dropped. */
export function parseReport(raw: unknown): Report | undefined {
  if (typeof raw !== "object" || raw === null) return undefined;
  const r = raw as Record<string, unknown>;
  const type = [...VITALS, "error"].find((t) => t === r.type) as MetricType | undefined;
  if (!type) return undefined;
  const page = cleanPage(r.page);
  if (type === "error") {
    const message = cleanMessage(r.message);
    return message ? { type, value: 0, message, page } : undefined;
  }
  if (typeof r.value !== "number" || !Number.isFinite(r.value) || r.value < 0) return undefined;
  return { type, value: Math.round(r.value * 1000) / 1000, message: "", page };
}

/** Allow RATE_LIMIT reports per person per window. Keeps its counts in memory. */
export function createLimiter(limit = RATE_LIMIT, windowMs = RATE_WINDOW_MS) {
  const seen = new Map<string, { start: number; count: number }>();
  return (user: string, nowMs: number): boolean => {
    const entry = seen.get(user);
    if (!entry || nowMs - entry.start >= windowMs) {
      seen.set(user, { start: nowMs, count: 1 });
      return true;
    }
    entry.count++;
    return entry.count <= limit;
  };
}

export type Limiter = ReturnType<typeof createLimiter>;

/** Record one report and drop at most PRUNE_BATCH documents older than KEEP_DAYS. Never throws. */
export async function recordMetric(db: Db, report: Report, email: string, now: Date): Promise<void> {
  try {
    const repo = db.repo<WebMetric>(COLLECTION);
    await repo.create({ ...report, user: userLabel(email), at: now.toISOString() });
    const cutoff = new Date(now.getTime() - KEEP_DAYS * DAY_MS).toISOString();
    const old = await repo.list({ where: [{ field: "at", op: "<", value: cutoff }], orderBy: { field: "at" }, limit: PRUNE_BATCH });
    for (const doc of old) await repo.delete(doc.id);
  } catch (err) {
    console.error("web-metrics: could not write", err instanceof Error ? err.name : "unknown");
  }
}

/** What the API route answers: 204 stored or ignored, 400 bad body, 401 not signed in, 429 too many. */
export async function ingest(
  db: Db,
  email: string | null | undefined,
  body: string,
  limiter: Limiter,
  now: Date = new Date(),
): Promise<number> {
  if (!email) return 401;
  if (!limiter(email, now.getTime())) return 429;
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return 400;
  }
  if (isUsageBody(parsed)) {
    const events = parseBatch(parsed, now.getTime());
    if (!events) return 400;
    await recordUsage(db, events, userLabel(email), now);
    return 204;
  }
  const report = parseReport(parsed);
  if (!report) return 400;
  await recordMetric(db, report, email, now);
  return 204;
}

/** Google's Core Web Vitals limits for LCP, in ms. */
export const LCP_GOOD = 2500;
export const LCP_POOR = 4000;
export type Rating = "good" | "needs-work" | "poor";

export function rateLcp(ms: number): Rating {
  if (ms <= LCP_GOOD) return "good";
  return ms <= LCP_POOR ? "needs-work" : "poor";
}

export const RATING_TEXT: Record<Rating, string> = { good: "מהיר", "needs-work": "בינוני", poor: "איטי" };

/** 75th percentile, nearest rank. */
export function p75(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.75) - 1];
}

/** "1.8 שנ׳" or "850 מ״ש". */
export function loadTimeText(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} מ״ש`;
  return `${new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(ms / 1000)} שנ׳`;
}

export type PageSpeed = { page: string; samples: number; p75: number; text: string; rating: Rating; ratingText: string };

/** p75 LCP per page, slowest first. */
export function buildSpeed(metrics: readonly WebMetric[]): PageSpeed[] {
  const byPage = new Map<string, number[]>();
  for (const m of metrics) {
    if (m.type !== "LCP") continue;
    byPage.set(m.page, [...(byPage.get(m.page) ?? []), m.value]);
  }
  return [...byPage.entries()]
    .map(([page, values]): PageSpeed => {
      const value = p75(values);
      const rating = rateLcp(value);
      return { page, samples: values.length, p75: value, text: loadTimeText(value), rating, ratingText: RATING_TEXT[rating] };
    })
    .sort((a, b) => b.p75 - a.p75 || a.page.localeCompare(b.page));
}

export type BrowserError = { id: string; message: string; page: string; user: string; time: string };

/** The newest MAX_ERRORS_SHOWN errors, newest first. */
export function buildErrors(metrics: readonly WebMetric[], now: Date): BrowserError[] {
  return metrics
    .filter((m) => m.type === "error")
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, MAX_ERRORS_SHOWN)
    .map((m) => ({ id: m.id, message: m.message, page: m.page, user: m.user, time: runTimeText(m.at, now) }));
}

export type WebView = { speed: PageSpeed[]; errors: BrowserError[] };

/** The two sections on ניטור. Each type is read with a single equality filter (no index). */
export async function loadWebView(db: Db, now: Date = new Date()): Promise<WebView> {
  // The newest reports, in one read. Ordering by `at` alone needs no composite index;
  // without an order, once there are more than MAX_READ reports the new ones were never shown.
  const recent = await db.repo<WebMetric>(COLLECTION).list({ orderBy: { field: "at", direction: "desc" }, limit: MAX_READ });
  return { speed: buildSpeed(recent), errors: buildErrors(recent, now) };
}
