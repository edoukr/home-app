/**
 * Readings on the smart-home page: what a room measures (temperature, humidity, power) and how
 * the internet is doing (Speedtest.net or Fast.com sensors in Home Assistant).
 *
 * A reading is plain data (entity, kind, number, unit), so other work, such as history graphs,
 * can keep it as it is.
 */
import { dateText } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import type { HaState } from "@/lib/ha";

export type RoomMeasureKind = "temperature" | "humidity" | "power";
export type InternetMeasureKind = "download" | "upload" | "ping";
export type MeasureKind = RoomMeasureKind | InternetMeasureKind;

/** One number Home Assistant reports. `id` is the entity it came from. */
export type Measure = { id: string; kind: MeasureKind; value: number; unit: string };

/** Room readings in the order the page shows them. */
export const ROOM_KINDS: readonly RoomMeasureKind[] = ["temperature", "humidity", "power"];

export const MEASURE_NAMES: Readonly<Record<MeasureKind, string>> = {
  temperature: "טמפרטורה",
  humidity: "לחות",
  power: "צריכת חשמל",
  download: "הורדה",
  upload: "העלאה",
  ping: "פינג",
};

const DEFAULT_UNIT: Readonly<Record<MeasureKind, string>> = {
  temperature: "°C",
  humidity: "%",
  power: "W",
  download: "Mbit/s",
  upload: "Mbit/s",
  ping: "ms",
};

function num(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

/** Outside readings are not a room's (the band shows the outside temperature). */
const OUTSIDE = /outdoor|outside/;

/** What a room sensor measures, from its device class or, without one, its name. Null: not a room reading. */
export function roomKindOf(s: Pick<HaState, "entity_id" | "attributes">): RoomMeasureKind | null {
  if (!s.entity_id.startsWith("sensor.") || OUTSIDE.test(s.entity_id)) return null;
  const cls = s.attributes.device_class;
  if (typeof cls === "string") return (ROOM_KINDS as readonly string[]).includes(cls) ? (cls as RoomMeasureKind) : null;
  if (/_temperature$/.test(s.entity_id)) return "temperature";
  if (/_humidity$/.test(s.entity_id)) return "humidity";
  if (/_power$/.test(s.entity_id)) return "power";
  return null;
}

// ---------- Units ----------

/** Megabits per second in one of each speed unit Home Assistant may report. */
const MBIT: Readonly<Record<string, number>> = {
  "bit/s": 1e-6,
  bps: 1e-6,
  "kbit/s": 1e-3,
  "Kbit/s": 1e-3,
  kbps: 1e-3,
  "Mbit/s": 1,
  Mbps: 1,
  "Gbit/s": 1e3,
  Gbps: 1e3,
  "B/s": 8e-6,
  "kB/s": 8e-3,
  "KB/s": 8e-3,
  "KiB/s": (8 * 1024) / 1e6,
  "MB/s": 8,
  "MiB/s": (8 * 1024 * 1024) / 1e6,
  "GB/s": 8e3,
};

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The sensor's unit, when it has one. */
export function unitOf(s: Pick<HaState, "attributes">): string | null {
  const unit = s.attributes.unit_of_measurement;
  return typeof unit === "string" && unit ? unit : null;
}

/**
 * A number in the unit the app shows (°C, Mbit/s, ms), from the unit Home Assistant gives.
 * An unknown unit, or none, leaves the number as it is. Power keeps its own unit (W, kW).
 */
export function toShownUnit(kind: MeasureKind, value: number, unit: string | null): number {
  switch (kind) {
    case "temperature":
      if (unit === "°F" || unit === "F") return round1(((value - 32) * 5) / 9);
      if (unit === "K") return round1(value - 273.15);
      return value;
    case "download":
    case "upload":
      return unit && unit in MBIT && MBIT[unit] !== 1 ? round1(value * MBIT[unit]) : value;
    case "ping":
      return unit === "s" ? round1(value * 1000) : value;
    default:
      return value;
  }
}

/** Air in a room of a home is between these, in °C. */
const INDOOR = { low: 5, high: 40, suspect: 45 };

/**
 * A room temperature in °C. Some ACs send Fahrenheit for a while under a °C label (59 for 15°):
 * above 45° a number that is a room temperature once read as °F is taken as °F. Anything else
 * is kept as it came, so a real reading is never hidden.
 */
export function indoorCelsius(value: number): number {
  if (value <= INDOOR.suspect) return value;
  const c = round1(((value - 32) * 5) / 9);
  return c >= INDOOR.low && c <= INDOOR.high ? c : value;
}

/** A sensor's reading in the unit the app shows, or null when it is not a number (unavailable, unknown). */
export function measureOf(s: HaState, kind: MeasureKind): Measure | null {
  const raw = num(s.state);
  if (raw === null) return null;
  const unit = unitOf(s);
  const value = toShownUnit(kind, raw, unit);
  return { id: s.entity_id, kind, value, unit: kind === "power" ? (unit ?? DEFAULT_UNIT.power) : DEFAULT_UNIT[kind] };
}

/**
 * A room's readings: the first sensor of each kind, in the order given. When a room has no
 * temperature or humidity sensor, its AC's own reading (`current_temperature`, `current_humidity`).
 */
export function roomMeasures(sensors: readonly HaState[], acs: readonly HaState[]): Measure[] {
  const out: Measure[] = [];
  for (const kind of ROOM_KINDS) {
    const fromSensor = sensors
      .filter((s) => roomKindOf(s) === kind)
      .map((s) => measureOf(s, kind))
      .find((m) => m !== null);
    if (fromSensor) {
      out.push(kind === "temperature" ? { ...fromSensor, value: indoorCelsius(fromSensor.value) } : fromSensor);
      continue;
    }
    if (kind === "power") continue;
    const attr = kind === "temperature" ? "current_temperature" : "current_humidity";
    for (const ac of acs) {
      const value = num(ac.attributes[attr]);
      if (value !== null) {
        out.push({ id: ac.entity_id, kind, value: kind === "temperature" ? indoorCelsius(value) : value, unit: DEFAULT_UNIT[kind] });
        break;
      }
    }
  }
  return out;
}

const degrees = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 0 });

/** "21.5°", "48%", "450 W", "480 Mbps", "7 ms". */
export function measureText(m: Pick<Measure, "kind" | "value" | "unit">): string {
  switch (m.kind) {
    case "temperature":
      return `${degrees.format(m.value)}°`;
    case "humidity":
      return `${whole.format(m.value)}%`;
    case "power":
      return `${degrees.format(m.value)} ${m.unit}`;
    case "download":
    case "upload":
      return `${whole.format(m.value)} Mbps`;
    case "ping":
      return `${whole.format(m.value)} ms`;
  }
}

/** The readings a room's sheet shows: AC power only while it draws some (an AC that is off already says "כבוי"). */
export function sheetMeasures<T extends Pick<Measure, "kind" | "value">>(measures: readonly T[]): T[] {
  return measures.filter((m) => m.kind !== "power" || m.value > 0);
}

/** The short climate of a room, for the map and the room list: "21.5° · 48%". Empty when it has none. */
export function climateText(measures: readonly Pick<Measure, "kind" | "value" | "unit">[]): string {
  return measures
    .filter((m) => m.kind === "temperature" || m.kind === "humidity")
    .map(measureText)
    .join(" · ");
}

// ---------- Internet ----------

/** Speedtest.net (`sensor.speedtest_download`) and Fast.com (`sensor.fast_com_download`). */
const INTERNET = /^sensor\.(?:speedtest|fast_com)\w*?_(download|upload|ping)$/;

export type Quality = "great" | "good" | "slow";

export const QUALITY_TEXT: Readonly<Record<Quality, string>> = {
  great: "מהיר מאוד",
  good: "טוב",
  slow: "איטי",
};

export type InternetView = {
  /** Download, upload, ping: the ones Home Assistant has, in that order. */
  measures: Measure[];
  quality: Quality | null;
  /** When the last test ran (ISO), or null. */
  at: string | null;
};

/**
 * How good the connection is for a home: video calls and 4K streaming need about 25 Mbps,
 * and a ping under 30 ms feels instant. Null without a download speed.
 */
export function quality(download: number | null, ping: number | null): Quality | null {
  if (download === null) return null;
  if (download >= 100 && (ping === null || ping <= 30)) return "great";
  if (download >= 25 && (ping === null || ping <= 80)) return "good";
  return "slow";
}

/** The newest time Home Assistant took a reading of this entity. */
function readAt(s: HaState): string | null {
  for (const t of [s.last_reported, s.last_updated, s.last_changed]) {
    if (typeof t === "string" && !Number.isNaN(Date.parse(t))) return t;
  }
  return null;
}

/** The internet's readings, or null when Home Assistant has no speed test (the page then shows no row). */
export function internetView(states: readonly HaState[]): InternetView | null {
  const measures: Measure[] = [];
  let at: string | null = null;
  for (const kind of ["download", "upload", "ping"] as const) {
    const s = states.find((x) => INTERNET.exec(x.entity_id)?.[1] === kind && num(x.state) !== null);
    if (!s) continue;
    measures.push(measureOf(s, kind)!);
    const t = readAt(s);
    if (t && (!at || Date.parse(t) > Date.parse(at))) at = t;
  }
  if (measures.length === 0) return null;
  const value = (kind: MeasureKind) => measures.find((m) => m.kind === kind)?.value ?? null;
  return { measures, quality: quality(value("download"), value("ping")), at };
}

/** What the internet row's small line shows: download and upload, or the ping when there is no speed. */
export function internetLineMeasures(view: Pick<InternetView, "measures">): Measure[] {
  const speeds = view.measures.filter((m) => m.kind !== "ping");
  return speeds.length > 0 ? speeds : view.measures;
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "היום 14:00", "אתמול 21:00", "03/12/2026 19:00". */
export function checkedText(iso: string, now: Date): string {
  const when = new Date(iso);
  return `${dateText(todayIso(when), todayIso(now))} ${clock.format(when)}`;
}
