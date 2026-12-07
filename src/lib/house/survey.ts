/**
 * Turning raw readings into signal samples:
 * - WiZ bulbs answer a UDP getPilot with their own rssi.
 * - Home Assistant history of the phone's Wi-Fi signal sensor, cut into the
 *   time windows of a walking survey ("stand in the hall 60 s").
 */

export interface PilotReading {
  /** Last 6 hex characters of the bulb MAC, lower case. */
  id: string;
  mac: string;
  rssi: number;
}

/** Parses one WiZ getPilot reply. Returns null for anything that is not a usable reading. */
export function parsePilot(text: string): PilotReading | null {
  let j: unknown;
  try {
    j = JSON.parse(text);
  } catch {
    return null;
  }
  const r = (j as { result?: { mac?: unknown; rssi?: unknown } })?.result;
  if (!r || typeof r.mac !== "string" || r.mac.length < 6 || typeof r.rssi !== "number") return null;
  const mac = r.mac.toLowerCase();
  return { id: mac.slice(-6), mac, rssi: r.rssi };
}

export interface Stats {
  n: number;
  mean: number;
  median: number;
  min: number;
  max: number;
}

export function stats(values: number[]): Stats | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  const mean = Math.round((s.reduce((a, b) => a + b, 0) / s.length) * 10) / 10;
  return { n: s.length, mean, median, min: s[0], max: s[s.length - 1] };
}

/** Per-bulb stats over several broadcast rounds. */
export function summarizePilots(readings: PilotReading[]): Map<string, Stats> {
  const by = new Map<string, number[]>();
  for (const r of readings) by.set(r.id, [...(by.get(r.id) ?? []), r.rssi]);
  return new Map([...by].map(([id, v]) => [id, stats(v) as Stats]));
}

/** One Home Assistant history row (state is a string, may be "unavailable"). */
export interface HistoryRow {
  state: string;
  last_changed: string;
}

export interface SurveyWindow {
  label: string;
  start: string;
  end: string;
}

/**
 * Stats of a sensor inside each window. Home Assistant stores changes only,
 * so the value in force when a window starts counts as one reading too.
 * Non-numeric states (unavailable, unknown) are skipped.
 */
export function windowStats(history: HistoryRow[], windows: SurveyWindow[]): { label: string; stats: Stats | null }[] {
  const rows = history
    .map((h) => ({ t: Date.parse(h.last_changed), v: Number(h.state), ok: h.state.trim() !== "" && Number.isFinite(Number(h.state)) }))
    .sort((a, b) => a.t - b.t);
  return windows.map((w) => {
    const start = Date.parse(w.start);
    const end = Date.parse(w.end);
    const values: number[] = [];
    const before = rows.filter((r) => r.t <= start).at(-1);
    if (before?.ok) values.push(before.v);
    for (const r of rows) if (r.t > start && r.t <= end && r.ok) values.push(r.v);
    return { label: w.label, stats: stats(values) };
  });
}
