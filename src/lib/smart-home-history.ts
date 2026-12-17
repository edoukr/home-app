/**
 * Smart home graphs: temperatures, lights and ACs over time, read on demand from
 * Home Assistant's own recorder (no copy in our database, no job). Retention is
 * whatever the recorder keeps (`purge_keep_days`, 10 days by default).
 */
import { getHistory, getStates, haConfig, type FetchFn, type HaHistoryRow, type HaState } from "@/lib/ha";
import { BRIGHT_FROM } from "@/lib/smart-home-map";
import {
  formatDegrees,
  HIDDEN,
  lastRunText,
  MODES,
  NAMES,
  nameOf,
  num,
  ROOMS,
  roomOf,
  type Failure,
} from "@/lib/smart-home";

type Env = Record<string, string | undefined>;

// ---------- Range ----------

export const RANGES = ["day", "week"] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_LABELS: Readonly<Record<Range, string>> = { day: "24 שעות", week: "שבוע" };

const HOUR = 3_600_000;
const RANGE_MS: Readonly<Record<Range, number>> = { day: 24 * HOUR, week: 7 * 24 * HOUR };
/** Points on a line: every 10 minutes for a day, every hour for a week. */
export const POINTS: Readonly<Record<Range, number>> = { day: 145, week: 169 };

export function parseRange(value: unknown): Range {
  return value === "week" ? "week" : "day";
}

// ---------- Steps: a state that holds until the next change ----------

export type Step<T> = { t: number; v: T };

/** When a row took effect: an attribute change moves `last_updated` only. */
function rowTime(row: HaHistoryRow): number {
  return Date.parse(row.last_updated ?? row.last_changed ?? "");
}

/** Rows to steps, oldest first. Rows with no readable time are dropped. */
export function toSteps<T>(rows: readonly HaHistoryRow[], map: (row: HaHistoryRow) => T): Step<T>[] {
  return rows
    .map((row) => ({ t: rowTime(row), v: map(row) }))
    .filter((s) => Number.isFinite(s.t))
    .sort((a, b) => a.t - b.t);
}

/** The value that held at `time`: the last step at or before it, null before the first. */
export function valueAt<T>(steps: readonly Step<T>[], time: number): T | null {
  let found: T | null = null;
  for (const s of steps) {
    if (s.t > time) break;
    found = s.v;
  }
  return found;
}

/** `count` evenly spaced samples from `start` to `end`, both included. */
export function sample<T>(steps: readonly Step<T>[], start: number, end: number, count: number): (T | null)[] {
  return Array.from({ length: count }, (_, i) => valueAt(steps, start + ((end - start) * i) / (count - 1)));
}

export type Band = { from: number; to: number; value: string };

/**
 * Steps as bands across the range, as fractions 0-1 of it. Equal neighbours merge;
 * a null value (no data, unavailable) leaves a gap.
 */
export function toBands(steps: readonly Step<string | null>[], start: number, end: number): Band[] {
  const span = end - start;
  const bands: Band[] = [];
  steps.forEach((s, i) => {
    const from = Math.max(s.t, start);
    const to = Math.min(steps[i + 1]?.t ?? end, end);
    if (s.v === null || to <= from) return;
    const band = { from: (from - start) / span, to: (to - start) / span, value: s.v };
    const last = bands.at(-1);
    if (last && last.value === band.value && last.to === band.from) last.to = band.to;
    else bands.push(band);
  });
  return bands;
}

/** The band under a point of the range (0-1), or null in a gap. */
export function bandAt(bands: readonly Band[], x: number): string | null {
  return bands.find((b) => x >= b.from && x <= b.to)?.value ?? null;
}

// ---------- Line charts ----------

export type LineSeries = {
  id: string;
  name: string;
  /** Color slot 1-4, in table order. */
  slot: number;
  values: (number | null)[];
  /** Formatted: the value at each point (null in a gap). */
  texts: (string | null)[];
  last: string | null;
  low: string | null;
  high: string | null;
};

export type Tick = { at: number; label: string };

export type LineChart = {
  key: string;
  title: string;
  series: LineSeries[];
  min: number;
  max: number;
  /** Fractions of the height from the bottom. */
  yTicks: Tick[];
};

/** At most this many lines share a chart (one color each); more go to a second chart. */
export const MAX_SERIES = 4;

type Kind = { key: string; title: string; format: (n: number) => string };

const number = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });

/** What a sensor measures: Home Assistant's device class, else a guess from the id, else its unit. */
export function sensorKind(s: HaState): Kind {
  const cls = typeof s.attributes.device_class === "string" ? s.attributes.device_class : "";
  const unit = typeof s.attributes.unit_of_measurement === "string" ? s.attributes.unit_of_measurement : "";
  if (cls === "temperature" || (!cls && s.entity_id.includes("temperature"))) {
    return { key: "temperature", title: "טמפרטורה", format: formatDegrees };
  }
  if (cls === "humidity" || (!cls && s.entity_id.includes("humidity"))) {
    return { key: "humidity", title: "לחות", format: (n) => `${number.format(n)}%` };
  }
  const key = cls || unit || "other";
  return { key, title: unit || cls || "עוד", format: (n) => (unit ? `${number.format(n)} ${unit}` : number.format(n)) };
}

/** A y range with some air, at least 2 units tall, on whole numbers. */
export function yRange(values: readonly (number | null)[]): { min: number; max: number } {
  const real = values.filter((v): v is number => v !== null);
  if (real.length === 0) return { min: 0, max: 2 };
  let min = Math.floor(Math.min(...real));
  let max = Math.ceil(Math.max(...real));
  if (max - min < 2) {
    const mid = Math.round((min + max) / 2);
    min = mid - 1;
    max = mid + 1;
  }
  return { min, max };
}

/** Table order: listed entities first, in NAMES order. */
function rank(id: string): number {
  const i = Object.keys(NAMES).indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/** Line charts, one per kind (temperature, humidity...), at most MAX_SERIES lines each. */
export function lineCharts(
  sensors: readonly HaState[],
  history: Readonly<Record<string, HaHistoryRow[]>>,
  start: number,
  end: number,
  count: number,
): LineChart[] {
  const groups = new Map<string, { kind: Kind; states: HaState[] }>();
  for (const s of sensors) {
    const kind = sensorKind(s);
    const group = groups.get(kind.key) ?? { kind, states: [] };
    group.states.push(s);
    groups.set(kind.key, group);
  }
  const charts: LineChart[] = [];
  for (const { kind, states } of groups.values()) {
    const sorted = [...states].sort((a, b) => rank(a.entity_id) - rank(b.entity_id));
    for (let part = 0; part * MAX_SERIES < sorted.length; part++) {
      const chunk = sorted.slice(part * MAX_SERIES, (part + 1) * MAX_SERIES);
      const series = chunk.map((s, i): LineSeries => {
        const values = sample(toSteps(history[s.entity_id] ?? [], (r) => num(r.state)), start, end, count);
        const real = values.filter((v): v is number => v !== null);
        const fmt = (v: number | null | undefined) => (v === null || v === undefined ? null : kind.format(v));
        return {
          id: s.entity_id,
          name: nameOf(s),
          slot: i + 1,
          values,
          texts: values.map(fmt),
          last: fmt(values.at(-1)),
          low: real.length ? kind.format(Math.min(...real)) : null,
          high: real.length ? kind.format(Math.max(...real)) : null,
        };
      });
      const { min, max } = yRange(series.flatMap((s) => s.values));
      charts.push({
        key: part === 0 ? kind.key : `${kind.key}-${part + 1}`,
        title: kind.title,
        series,
        min,
        max,
        yTicks: [min, (min + max) / 2, max].map((v) => ({ at: (v - min) / (max - min), label: kind.format(v) })),
      });
    }
  }
  return charts;
}

/**
 * An SVG path for a line in a `width` x `height` box. A gap (null) lifts the pen,
 * so missing data is never drawn as a straight line across.
 */
export function linePath(values: readonly (number | null)[], min: number, max: number, width: number, height: number): string {
  const step = width / Math.max(1, values.length - 1);
  const round = (n: number) => Math.round(n * 100) / 100;
  let pen = false;
  const parts: string[] = [];
  values.forEach((v, i) => {
    if (v === null) {
      pen = false;
      return;
    }
    const y = height - ((v - min) / (max - min)) * height;
    parts.push(`${pen ? "L" : "M"}${round(i * step)} ${round(y)}`);
    pen = true;
  });
  return parts.join(" ");
}

/** The point under a finger at `fraction` (0-1) of the width. */
export function indexAt(fraction: number, count: number): number {
  return Math.min(count - 1, Math.max(0, Math.round(fraction * (count - 1))));
}

// ---------- Timelines: lights and ACs ----------

export type TimelineRow = { id: string; name: string; bands: Band[] };
export type TimelineGroup = { room: string; rows: TimelineRow[] };

/** Same paint as the map: bright, dimmed, off. Null while the bulb is unavailable. */
export function lightPaint(row: HaHistoryRow): string | null {
  if (row.state === "off") return "off";
  if (row.state !== "on") return null;
  const raw = num(row.attributes?.brightness);
  if (raw === null) return "bright";
  return Math.round((raw / 255) * 100) >= BRIGHT_FROM ? "bright" : "dim";
}

/** The AC's mode ("cool"), "off", or null while unavailable. */
export function acMode(row: HaHistoryRow): string | null {
  return row.state === "unavailable" || row.state === "unknown" ? null : row.state;
}

export const LIGHT_LABELS: Readonly<Record<string, string>> = { bright: "דולק", dim: "מעומעם", off: "כבוי" };

/** "קירור", "כבוי", or the mode as Home Assistant names it. */
export function modeLabel(mode: string): string {
  return mode === "off" ? "כבוי" : (MODES[mode] ?? mode);
}

const roomName = (id: string) => ROOMS.find((r) => r.key === roomOf(id))!.name;

// ---------- Axis ----------

const hourFmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Jerusalem" });
const dayFmt = new Intl.DateTimeFormat("he-IL", { weekday: "short", timeZone: "Asia/Jerusalem" });

/**
 * Every 6 hours ("06:00") for a day, every midnight ("ד׳") for a week, in Israel time.
 * Not right at the edges, where a label would be cut.
 */
export function xTicks(range: Range, start: number, end: number): Tick[] {
  const ticks: Tick[] = [];
  const edge = (end - start) * 0.03;
  for (let t = Math.ceil((start + edge) / HOUR) * HOUR; t <= end - edge; t += HOUR) {
    const hour = Number(hourFmt.format(t));
    if (range === "day" && hour % 6 === 0) ticks.push({ at: (t - start) / (end - start), label: `${String(hour).padStart(2, "0")}:00` });
    if (range === "week" && hour === 0) {
      ticks.push({ at: (t - start) / (end - start), label: dayFmt.format(t).replace(/^יום /, "") });
    }
  }
  return ticks;
}

// ---------- The view ----------

export type HistoryView = {
  range: Range;
  /** The time under each point, "היום 14:20". */
  times: string[];
  xTicks: Tick[];
  charts: LineChart[];
  lights: TimelineGroup[];
  acs: TimelineRow[];
  /** The AC modes that show, for the key. */
  acModes: string[];
};

/** Which entities the page draws: listed sensors, every light and AC (not hidden). */
export function chartedEntities(states: readonly HaState[]): { sensors: HaState[]; lights: HaState[]; acs: HaState[] } {
  const shown = states.filter((s) => !HIDDEN.has(s.entity_id));
  const domain = (d: string) => shown.filter((s) => s.entity_id.startsWith(`${d}.`));
  return {
    sensors: domain("sensor").filter((s) => NAMES[s.entity_id]),
    lights: domain("light"),
    acs: domain("climate"),
  };
}

export function buildHistoryView(
  states: readonly HaState[],
  history: Readonly<Record<string, HaHistoryRow[]>>,
  range: Range,
  now: Date,
): HistoryView {
  const end = now.getTime();
  const start = end - RANGE_MS[range];
  const count = POINTS[range];
  const { sensors, lights, acs } = chartedEntities(states);

  const lightRows = lights.map((s) => ({
    id: s.entity_id,
    room: roomOf(s.entity_id),
    name: nameOf(s),
    bands: toBands(toSteps(history[s.entity_id] ?? [], lightPaint), start, end),
  }));
  const lightGroups = ROOMS.map((r) => ({
    room: r.name,
    rows: lightRows
      .filter((l) => l.room === r.key)
      .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, "he"))
      .map(({ id, name, bands }) => ({ id, name, bands })),
  })).filter((g) => g.rows.length > 0);

  const acRows = [...acs]
    .sort((a, b) => rank(a.entity_id) - rank(b.entity_id))
    .map((s) => ({
      id: s.entity_id,
      name: roomOf(s.entity_id) === "other" ? nameOf(s) : roomName(s.entity_id),
      bands: toBands(toSteps(history[s.entity_id] ?? [], acMode), start, end),
    }));
  const seen = new Set(acRows.flatMap((r) => r.bands.map((b) => b.value)));
  const modeOrder = ["off", ...Object.keys(MODES)];
  const modeRank = (m: string) => (modeOrder.includes(m) ? modeOrder.indexOf(m) : modeOrder.length);

  return {
    range,
    times: Array.from({ length: count }, (_, i) =>
      lastRunText(new Date(start + ((end - start) * i) / (count - 1)).toISOString(), now),
    ),
    xTicks: xTicks(range, start, end),
    charts: lineCharts(sensors, history, start, end, count),
    lights: lightGroups,
    acs: acRows,
    acModes: [...seen].sort((a, b) => modeRank(a) - modeRank(b) || a.localeCompare(b)),
  };
}

// ---------- Loading ----------

/** "history": Home Assistant answers, but not with its recorder (off, or the proxy blocks the path). */
export type HistoryFailure = Failure | "history";
export type HistoryResult = { ok: true; view: HistoryView } | { ok: false; reason: HistoryFailure };

export const HISTORY_FAILURE_TEXT = {
  title: "אין היסטוריה מ-Home Assistant",
  hint: "המכשירים עונים, אבל /api/history לא. אולי ה-recorder כבוי.",
};

type Options = { range?: Range; env?: Env; fetchFn?: FetchFn; now?: Date };

export async function loadHistory({ range = "day", env = process.env, fetchFn = fetch, now = new Date() }: Options = {}): Promise<HistoryResult> {
  const cfg = haConfig(env);
  if (!cfg) return { ok: false, reason: "off" };
  const current = await getStates(cfg, fetchFn);
  if (!current.ok) return current;

  const { sensors, lights, acs } = chartedEntities(current.states);
  const end = now;
  const start = new Date(now.getTime() - RANGE_MS[range]);
  const id = (s: HaState) => s.entity_id;
  // Sensors need only their states (small); lights and ACs need brightness and mode attributes.
  const [plain, rich] = await Promise.all([
    getHistory(cfg, { start, end, entities: sensors.map(id), attributes: false }, fetchFn),
    getHistory(cfg, { start, end, entities: [...lights, ...acs].map(id), attributes: true }, fetchFn),
  ]);
  // A refused token is still the token; any other failure here is the recorder (states just worked).
  const fail = (reason: Failure): HistoryResult => ({ ok: false, reason: reason === "auth" ? "auth" : "history" });
  if (!plain.ok) return fail(plain.reason);
  if (!rich.ok) return fail(rich.reason);
  return { ok: true, view: buildHistoryView(current.states, { ...plain.history, ...rich.history }, range, now) };
}
