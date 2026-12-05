import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import type { FetchFn } from "@/lib/gmail-oauth";

type Env = Record<string, string | undefined>;

export const PERIODS = ["24h", "7d", "30d"] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = "24h";
export const PERIOD_NAMES: Record<Period, string> = { "24h": "24 שעות", "7d": "7 ימים", "30d": "30 יום" };

const HOUR = 3600;
/** Whole period and one chart bucket, in seconds. */
export const PERIOD_SECONDS: Record<Period, { total: number; bucket: number }> = {
  "24h": { total: 24 * HOUR, bucket: HOUR },
  "7d": { total: 7 * 24 * HOUR, bucket: 6 * HOUR },
  "30d": { total: 30 * 24 * HOUR, bucket: 24 * HOUR },
};

export const SERVICE = "home-app";
export const DEFAULT_BUDGET_SHEKEL = 75;

export function parsePeriod(raw: string | undefined): Period {
  return PERIODS.find((p) => p === raw) ?? DEFAULT_PERIOD;
}

export type MetricName = "requests" | "errors" | "latency50" | "latency95" | "starts";

export type MetricQuery = {
  metric: MetricName;
  /** Window start and end (ISO). Buckets are consecutive from start. */
  start: string;
  end: string;
  bucketSeconds: number;
};

/** One value per bucket, oldest first. null = no data in that bucket. */
export type MetricSource = (query: MetricQuery) => Promise<(number | null)[]>;

/** The source cannot read metrics (permission, no token). Shown as "no access yet". */
export class NoAccessError extends Error {}

type Spec = { type: string; filter: string; aligner: string; reducer: string };
const RUN = "run.googleapis.com";
const SPECS: Record<MetricName, Spec> = {
  requests: { type: `${RUN}/request_count`, filter: "", aligner: "ALIGN_DELTA", reducer: "REDUCE_SUM" },
  errors: { type: `${RUN}/request_count`, filter: ' AND metric.labels.response_code_class="5xx"', aligner: "ALIGN_DELTA", reducer: "REDUCE_SUM" },
  latency50: { type: `${RUN}/request_latencies`, filter: "", aligner: "ALIGN_DELTA", reducer: "REDUCE_PERCENTILE_50" },
  latency95: { type: `${RUN}/request_latencies`, filter: "", aligner: "ALIGN_DELTA", reducer: "REDUCE_PERCENTILE_95" },
  starts: { type: `${RUN}/container/startup_latencies`, filter: "", aligner: "ALIGN_DELTA", reducer: "REDUCE_SUM" },
};

export const METADATA_TOKEN_URL = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token";
const DEFAULT_PROJECT = "home-management-516617";

export function monitoringUrl(env: Env, q: MetricQuery): string {
  const base = env.MONITORING_API_BASE?.trim() || "https://monitoring.googleapis.com";
  const project = env.GOOGLE_CLOUD_PROJECT?.trim() || DEFAULT_PROJECT;
  const spec = SPECS[q.metric];
  const filter = `metric.type="${spec.type}" AND resource.type="cloud_run_revision" AND resource.labels.service_name="${SERVICE}"${spec.filter}`;
  const params = new URLSearchParams({
    filter,
    "interval.startTime": q.start,
    "interval.endTime": q.end,
    "aggregation.alignmentPeriod": `${q.bucketSeconds}s`,
    "aggregation.perSeriesAligner": spec.aligner,
    "aggregation.crossSeriesReducer": spec.reducer,
  });
  return `${base}/v3/projects/${project}/timeSeries?${params}`;
}

type Point = {
  interval?: { endTime?: string };
  value?: { int64Value?: string; doubleValue?: number; distributionValue?: { count?: string } };
};

function pointValue(p: Point): number {
  const v = p.value;
  if (v?.distributionValue) return Number(v.distributionValue.count ?? 0);
  if (v?.int64Value !== undefined) return Number(v.int64Value);
  return v?.doubleValue ?? 0;
}

/** Place API points (any order) into consecutive buckets from `start`. */
export function toBuckets(points: readonly Point[], q: MetricQuery): (number | null)[] {
  const start = Date.parse(q.start);
  const size = q.bucketSeconds * 1000;
  const count = Math.max(1, Math.round((Date.parse(q.end) - start) / size));
  const out: (number | null)[] = Array.from({ length: count }, () => null);
  for (const p of points) {
    const index = Math.round((Date.parse(p.interval?.endTime ?? "") - start) / size) - 1;
    if (index >= 0 && index < count) out[index] = pointValue(p);
  }
  return out;
}

/** Cloud Monitoring API, using the Cloud Run service account. */
export function cloudMonitoring(env: Env = process.env, fetchFn: FetchFn = fetch): MetricSource {
  let token: Promise<string | undefined> | undefined;
  const getToken = async (): Promise<string | undefined> => {
    if (env.MONITORING_API_BASE?.trim()) return undefined;
    let res: Response;
    try {
      res = await fetchFn(METADATA_TOKEN_URL, { headers: { "metadata-flavor": "Google" } });
    } catch {
      throw new NoAccessError("no token");
    }
    if (!res.ok) throw new NoAccessError("no token");
    return ((await res.json()) as { access_token: string }).access_token;
  };
  return async (q) => {
    token ??= getToken();
    const bearer = await token;
    const res = await fetchFn(monitoringUrl(env, q), { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });
    if (res.status === 401 || res.status === 403) throw new NoAccessError(`monitoring ${res.status}`);
    if (!res.ok) throw new Error(`monitoring ${res.status}`);
    const body = (await res.json()) as { timeSeries?: { points?: Point[] }[] };
    return toBuckets(body.timeSeries?.[0]?.points ?? [], q);
  };
}

const countFormat = new Intl.NumberFormat("he-IL");

/** "1,234". */
export function countText(n: number): string {
  return countFormat.format(Math.round(n));
}

/** "0.4%", "12%", "0%". */
export function percentText(share: number): string {
  const p = share * 100;
  return `${new Intl.NumberFormat("he-IL", { maximumFractionDigits: p < 10 ? 1 : 0 }).format(p)}%`;
}

/** "85 מ״ש", "1.2 שנ׳". null = no data. */
export function latencyText(ms: number | null): string {
  if (ms === null) return "—";
  if (ms < 1000) return `${Math.round(ms)} מ״ש`;
  return `${new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 }).format(ms / 1000)} שנ׳`;
}

export type Tile = {
  key: string;
  label: string;
  value: string;
  /** Chart values, oldest first. null = no data. */
  series: (number | null)[];
  /** True when this tile is a problem (errors above 1%). */
  bad: boolean;
};

export type ServerView =
  | { status: "ok"; tiles: Tile[] }
  | { status: "no-access" }
  | { status: "error" };

const sum = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

/** The "שרת" section: totals and one small chart per metric. */
export async function loadServerView(source: MetricSource, period: Period, now: Date = new Date()): Promise<ServerView> {
  const { total, bucket } = PERIOD_SECONDS[period];
  const end = now.toISOString();
  const start = new Date(now.getTime() - total * 1000).toISOString();
  const q = (metric: MetricName, bucketSeconds = bucket): MetricQuery => ({ metric, start, end, bucketSeconds });
  try {
    const [requests, errors, p50, p95, starts, all50, all95] = await Promise.all([
      source(q("requests")),
      source(q("errors")),
      source(q("latency50")),
      source(q("latency95")),
      source(q("starts")),
      source(q("latency50", total)),
      source(q("latency95", total)),
    ]);
    const requestTotal = sum(requests);
    const share = requestTotal > 0 ? sum(errors) / requestTotal : 0;
    const errorShare = requests.map((r, i) => (r ? (errors[i] ?? 0) / r : r === 0 ? 0 : null));
    return {
      status: "ok",
      tiles: [
        { key: "requests", label: "בקשות", value: countText(requestTotal), series: requests, bad: false },
        { key: "errors", label: "שגיאות שרת (5xx)", value: percentText(share), series: errorShare, bad: share > 0.01 },
        { key: "p50", label: "זמן תגובה חציוני", value: latencyText(all50[0] ?? null), series: p50, bad: false },
        { key: "p95", label: "זמן תגובה p95", value: latencyText(all95[0] ?? null), series: p95, bad: false },
        { key: "starts", label: "התחלות קרות", value: countText(sum(starts)), series: starts, bad: false },
      ],
    };
  } catch (e) {
    return e instanceof NoAccessError ? { status: "no-access" } : { status: "error" };
  }
}

/** SVG polyline points ("x,y x,y") in a width x height box. Missing values sit at the bottom. */
export function sparkPoints(series: readonly (number | null)[], width = 120, height = 32, pad = 2): string {
  const values = series.map((v) => v ?? 0);
  const max = Math.max(...values, 0);
  const step = series.length > 1 ? (width - 2 * pad) / (series.length - 1) : 0;
  return values
    .map((v, i) => {
      const x = series.length > 1 ? pad + i * step : width / 2;
      const y = max > 0 ? height - pad - (v / max) * (height - 2 * pad) : height - pad;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

type BudgetDoc = { id: string; costAmount?: number; budgetAmount?: number; updatedAt?: string };

export type CostView =
  | { status: "missing"; text: string }
  | { status: "ok"; text: string; percent: number; updated: string; over: boolean };

/** The "עלות" section: the spend that the kill switch keeps in ops/budget. */
export async function loadCostView(db: Db): Promise<CostView> {
  const doc = await db.repo<BudgetDoc>("ops").get("budget");
  if (!doc || typeof doc.costAmount !== "number") {
    return { status: "missing", text: "עוד אין נתוני עלות. הם מתעדכנים כשגוגל שולחת עדכון תקציב." };
  }
  const budgetAmount = typeof doc.budgetAmount === "number" && doc.budgetAmount > 0 ? doc.budgetAmount : DEFAULT_BUDGET_SHEKEL;
  const spent = formatShekel(Math.round(doc.costAmount * 100));
  const budget = formatShekel(Math.round(budgetAmount * 100));
  const at = Date.parse(doc.updatedAt ?? "");
  return {
    status: "ok",
    text: `${spent} מתוך ${budget}`,
    percent: Math.min(100, Math.round((doc.costAmount / budgetAmount) * 100)),
    updated: Number.isNaN(at) ? "" : `עודכן ב־${formatDate(todayIso(new Date(at)))}`,
    over: doc.costAmount >= budgetAmount,
  };
}
