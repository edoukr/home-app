/**
 * Smart home graphs: temperatures, lights and ACs over time, read on demand from
 * Home Assistant's own recorder (no copy in our database, no job). Retention is
 * whatever the recorder keeps (`purge_keep_days`, 10 days by default).
 */
import { getHistory, getStates, haConfig, type FetchFn, type HaHistoryRow, type HaState } from "@/lib/ha";
import { BRIGHT_FROM } from "@/lib/smart-home-map";
import {
  buildView,
  HIDDEN,
  lastRunText,
  MODES,
  nameOf,
  num,
  ROOMS,
  roomOf,
  tableNames,
  type Failure,
} from "@/lib/smart-home";
import { shiftDay } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import {
  indoorCelsius,
  MEASURE_NAMES,
  measureText,
  toShownUnit,
  unitOf,
  type MeasureKind,
} from "@/lib/smart-home-readings";

type Env = Record<string, string | undefined>;

// ---------- Range ----------

export const PRESETS = ["6h", "day", "3d", "week", "month"] as const;
export type Preset = (typeof PRESETS)[number];
export const PRESET_LABELS: Readonly<Record<Preset, string>> = {
  "6h": "6 שעות",
  day: "24 שעות",
  "3d": "3 ימים",
  week: "שבוע",
  month: "חודש",
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PRESET_MS: Readonly<Record<Preset, number>> = { "6h": 6 * HOUR, day: DAY, "3d": 3 * DAY, week: 7 * DAY, month: 30 * DAY };

/** The longest custom range, in days: a bigger answer from Home Assistant slows the page. */
export const MAX_DAYS = 31;
/** Points on a line, whatever the range (every 2 minutes for 6 hours, every 4 hours for a month). */
export const POINTS = 181;

/**
 * The time the graphs show. A preset ends now; a custom range runs from the start of
 * `from` to 23:59 of `to` (Israel days, YYYY-MM-DD), or to now when `to` is today.
 */
export type Span = { preset: Preset | null; from: string | null; to: string | null; start: number; end: number };

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const partsFmt = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** The same wall-clock time as `t` in Israel, read as if it were UTC. */
function israelWall(t: number): number {
  const p = Object.fromEntries(partsFmt.formatToParts(t).map((x) => [x.type, Number(x.value)]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

/** 00:00 of an Israel day, as a time. */
export function israelMidnight(day: string): number {
  const [y, m, d] = day.split("-").map(Number);
  const wanted = Date.UTC(y, m - 1, d);
  let t = wanted;
  // Two passes settle the offset, also on the day the clock moves.
  for (let i = 0; i < 2; i++) t -= israelWall(t) - wanted;
  return t;
}

/** A real day: YYYY-MM-DD that the calendar has. */
function isDay(value: unknown): value is string {
  if (typeof value !== "string" || !DAY_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** The range from the address: `range=<preset>`, or `start` and `end` days. 24 hours otherwise. */
export function parseSpan(params: { range?: unknown; start?: unknown; end?: unknown }, now: Date): Span {
  const end = now.getTime();
  if (isDay(params.start) && isDay(params.end)) {
    const [from, to] = params.start <= params.end ? [params.start, params.end] : [params.end, params.start];
    const today = todayIso(now);
    const last = to > today ? today : to;
    const stop = Math.min(end, israelMidnight(shiftDay(last, 1)) - 60_000);
    const first = from > last ? last : from;
    const begin = Math.max(israelMidnight(first), israelMidnight(shiftDay(last, 1 - MAX_DAYS)));
    if (begin < stop) return { preset: null, from: todayIso(new Date(begin)), to: last, start: begin, end: stop };
  }
  const preset = PRESETS.find((p) => p === params.range) ?? "day";
  return { preset, from: null, to: null, start: end - PRESET_MS[preset], end };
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

/**
 * One number to draw over time: a sensor's state, or an attribute of an AC (its own
 * `current_temperature` when the room has no thermometer). Same set as the page's readings.
 */
export type Metric = {
  id: string;
  attr: string | null;
  name: string;
  kind: MeasureKind;
  /** The unit the app shows (°C, Mbit/s...). */
  unit: string;
  /** The unit Home Assistant gives the history in, null when it gives none. */
  haUnit: string | null;
  /** A room's temperature: a number that only makes sense in °F is read as °F. */
  indoor: boolean;
};

/** A history number in the unit the app shows. */
export function shownValue(m: Pick<Metric, "kind" | "haUnit" | "indoor">, value: number): number {
  const v = toShownUnit(m.kind, value, m.haUnit);
  return m.indoor && m.kind === "temperature" ? indoorCelsius(v) : v;
}

/** Charts in page order, and the kinds each one draws (download and upload share one, same unit). */
export const CHART_KINDS: readonly { key: string; title: string; kinds: readonly MeasureKind[] }[] = [
  { key: "temperature", title: "טמפרטורה", kinds: ["temperature"] },
  { key: "humidity", title: "לחות", kinds: ["humidity"] },
  { key: "power", title: "צריכת חשמל", kinds: ["power"] },
  { key: "speed", title: "מהירות אינטרנט", kinds: ["download", "upload"] },
  { key: "ping", title: "פינג", kinds: ["ping"] },
];

const OUTSIDE = /outdoor|outside/;

/**
 * What the graphs draw: each room's readings (as the smart home page picks them), the outside
 * temperature, the internet speed test and the water heater's power.
 */
export function metricsOf(states: readonly HaState[], now: Date): Metric[] {
  const view = buildView(states, now);
  // Every reading came from one of these states.
  const haUnit = (id: string) => unitOf(states.find((x) => x.entity_id === id)!);
  const metrics: Metric[] = [];
  for (const r of view.rooms) {
    for (const m of r.measures) {
      const climate = m.id.startsWith("climate.");
      const attr = climate ? (m.kind === "temperature" ? "current_temperature" : "current_humidity") : null;
      // An AC's own reading is in Home Assistant's system unit (°C here).
      const unit = climate ? null : haUnit(m.id);
      metrics.push({ id: m.id, attr, name: r.name, kind: m.kind, unit: m.unit, haUnit: unit, indoor: m.kind === "temperature" });
    }
  }
  for (const t of view.temperatures.filter((x) => OUTSIDE.test(x.id))) {
    metrics.push({ id: t.id, attr: null, name: t.name, kind: "temperature", unit: "°C", haUnit: haUnit(t.id), indoor: false });
  }
  for (const m of view.internet?.measures ?? []) {
    metrics.push({ id: m.id, attr: null, name: MEASURE_NAMES[m.kind], kind: m.kind, unit: m.unit, haUnit: haUnit(m.id), indoor: false });
  }
  // The water heater's power, on the same chart as the rooms' (0 while it is off).
  const boiler = view.boiler?.power;
  if (boiler) metrics.push({ id: boiler.id, attr: null, name: view.boiler!.name, kind: "power", unit: boiler.unit, haUnit: haUnit(boiler.id), indoor: false });
  return metrics;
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

/** Table order: listed entities first, in table order (lights from HA_LIGHTS first). */
function rank(id: string): number {
  const i = Object.keys(tableNames()).indexOf(id);
  return i === -1 ? Number.MAX_SAFE_INTEGER : i;
}

/** Line charts, one per kind (temperature, humidity...), at most MAX_SERIES lines each. */
export function lineCharts(
  metrics: readonly Metric[],
  history: Readonly<Record<string, HaHistoryRow[]>>,
  start: number,
  end: number,
  count: number,
): LineChart[] {
  const charts: LineChart[] = [];
  for (const group of CHART_KINDS) {
    const mine = metrics.filter((m) => group.kinds.includes(m.kind));
    for (let part = 0; part * MAX_SERIES < mine.length; part++) {
      const chunk = mine.slice(part * MAX_SERIES, (part + 1) * MAX_SERIES);
      const series = chunk.map((m, i): LineSeries => {
        const read = (r: HaHistoryRow) => {
          const v = num(m.attr ? r.attributes?.[m.attr] : r.state);
          return v === null ? null : shownValue(m, v);
        };
        const values = sample(toSteps(history[m.id] ?? [], read), start, end, count);
        const real = values.filter((v): v is number => v !== null);
        const fmt = (v: number | null | undefined) => (v === null || v === undefined ? null : measureText({ kind: m.kind, value: v, unit: m.unit }));
        return {
          id: m.attr ? `${m.id}:${m.attr}` : m.id,
          name: m.name,
          slot: i + 1,
          values,
          texts: values.map(fmt),
          last: fmt(values.at(-1)),
          low: real.length ? fmt(Math.min(...real)) : null,
          high: real.length ? fmt(Math.max(...real)) : null,
        };
      });
      const { min, max } = yRange(series.flatMap((x) => x.values));
      const tick = (v: number) => measureText({ kind: chunk[0].kind, value: v, unit: chunk[0].unit });
      charts.push({
        key: part === 0 ? group.key : `${group.key}-${part + 1}`,
        title: group.title,
        series,
        min,
        max,
        yTicks: [min, (min + max) / 2, max].map((v) => ({ at: (v - min) / (max - min), label: tick(v) })),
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
const dateFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", timeZone: "Asia/Jerusalem" });

/**
 * Marks under the graph, in Israel time, about 4-6 of them: whole hours ("06:00") up to a day and
 * a half, then midnights: the weekday ("ד׳") up to 8 days, the date ("17/12") beyond.
 * Not right at the edges, where a label would be cut.
 */
export function xTicks(start: number, end: number): Tick[] {
  const span = end - start;
  const edge = span * 0.03;
  const at = (t: number) => (t - start) / span;
  const hours: number[] = [];
  for (let t = Math.ceil((start + edge) / HOUR) * HOUR; t <= end - edge; t += HOUR) hours.push(t);
  const hourOf = (t: number) => Number(hourFmt.format(t));
  if (span <= 36 * HOUR) {
    const every = span <= 6 * HOUR ? 1 : span <= 12 * HOUR ? 2 : 6;
    return hours
      .filter((t) => hourOf(t) % every === 0)
      .map((t) => ({ at: at(t), label: `${String(hourOf(t)).padStart(2, "0")}:00` }));
  }
  const midnights = hours.filter((t) => hourOf(t) === 0);
  if (span <= 8 * DAY) return midnights.map((t) => ({ at: at(t), label: dayFmt.format(t).replace(/^יום /, "") }));
  const every = Math.ceil(span / DAY / 6);
  return midnights.filter((_, i) => i % every === 0).map((t) => ({ at: at(t), label: dateFmt.format(t) }));
}

// ---------- The view ----------

/** "מהיום 14:00", "מאתמול 21:00", "מ-03/12/2026 19:00". */
export function fromWhen(text: string): string {
  return /^\d/.test(text) ? `מ־${text}` : `מ${text}`;
}

export type HistoryView = {
  span: Span;
  /** "ב-Home Assistant יש היסטוריה מאתמול 14:00" when its history starts after the range does, else null. */
  since: string | null;
  /** The range ends now (a preset, or a custom range up to today). */
  live: boolean;
  /** The time under each point, "היום 14:20". */
  times: string[];
  xTicks: Tick[];
  charts: LineChart[];
  lights: TimelineGroup[];
  acs: TimelineRow[];
  /** The AC modes that show, for the key. */
  acModes: string[];
};

/** The lights and ACs the page draws: all of them, but never hidden ones. */
export function devicesOf(states: readonly HaState[]): { lights: HaState[]; acs: HaState[] } {
  const shown = states.filter((s) => !HIDDEN.has(s.entity_id));
  return {
    lights: shown.filter((s) => s.entity_id.startsWith("light.")),
    acs: shown.filter((s) => s.entity_id.startsWith("climate.")),
  };
}

export function buildHistoryView(
  states: readonly HaState[],
  history: Readonly<Record<string, HaHistoryRow[]>>,
  span: Span,
  now: Date,
): HistoryView {
  const { start, end } = span;
  const count = POINTS;
  const { lights, acs } = devicesOf(states);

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

  const first = Math.min(...Object.values(history).flatMap((rows) => rows.map(rowTime).filter(Number.isFinite)));
  const late = Number.isFinite(first) && first > start + (end - start) * 0.02;

  return {
    span,
    since: late ? `ב-Home Assistant יש היסטוריה ${fromWhen(lastRunText(new Date(first).toISOString(), now))}` : null,
    live: end >= now.getTime() - 60_000,
    times: Array.from({ length: count }, (_, i) =>
      lastRunText(new Date(start + ((end - start) * i) / (count - 1)).toISOString(), now),
    ),
    xTicks: xTicks(start, end),
    charts: lineCharts(metricsOf(states, now), history, start, end, count),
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

type Options = { span?: Span; env?: Env; fetchFn?: FetchFn; now?: Date };

export async function loadHistory({ env = process.env, fetchFn = fetch, now = new Date(), ...options }: Options = {}): Promise<HistoryResult> {
  const span = options.span ?? parseSpan({}, now);
  const cfg = haConfig(env);
  if (!cfg) return { ok: false, reason: "off" };
  const current = await getStates(cfg, fetchFn);
  if (!current.ok) return current;

  const { lights, acs } = devicesOf(current.states);
  const sensors = [...new Set(metricsOf(current.states, now).filter((m) => !m.attr).map((m) => m.id))];
  const start = new Date(span.start);
  const end = new Date(span.end);
  const id = (s: HaState) => s.entity_id;
  // Sensors need only their states (small); lights and ACs need brightness and mode attributes.
  const [plain, rich] = await Promise.all([
    getHistory(cfg, { start, end, entities: sensors, attributes: false }, fetchFn),
    // ACs with attributes also carry their own current_temperature, for rooms with no thermometer.
    getHistory(cfg, { start, end, entities: [...lights, ...acs].map(id), attributes: true }, fetchFn),
  ]);
  // A refused token is still the token; any other failure here is the recorder (states just worked).
  const fail = (reason: Failure): HistoryResult => ({ ok: false, reason: reason === "auth" ? "auth" : "history" });
  if (!plain.ok) return fail(plain.reason);
  if (!rich.ok) return fail(rich.reason);
  return { ok: true, view: buildHistoryView(current.states, { ...plain.history, ...rich.history }, span, now) };
}
