import { bounds, pointInPolygon, segmentCross } from "./geometry.ts";
import { accessPoints, deviceHeight, SAMPLE_HEIGHT, type House, type Point, type SignalSample, type WallMaterial } from "./model.ts";

/**
 * Wi-Fi model: log-distance path loss plus a fixed loss per wall crossed.
 *   rssi = p0[source] - 10 * n * log10(distance) - sum(wall losses)
 * The client hears the strongest access point. p0 and n are fitted to the
 * measured samples; then the map is nudged toward the measurements in the
 * same room so it honors what was actually measured.
 */

/** dB lost going through one wall, 2.4 GHz, typical values. */
export const WALL_LOSS: Record<WallMaterial, number> = {
  drywall: 3,
  block: 6,
  exterior: 12,
  concrete: 25,
  glass: 2,
};

/**
 * Smart bulbs hear Wi-Fi worse than a phone (small antenna inside a metal
 * heat sink). Used only when one of the two kinds has no samples.
 */
export const DEFAULT_PHONE_GAIN = 6;

const MIN_DISTANCE = 0.5;

export type Source = "bulb" | "phone";

export interface Emitter {
  id: string;
  position: Point;
  height: number;
}

export interface PathModel {
  n: number;
  p0: Record<Source, number>;
  /** Root-mean-square error of the fit over the samples, dB. */
  rmse: number;
}

export interface WallHits {
  loss: number;
  walls: string[];
}

/** Wall loss along the straight line from `a` to `b` (doors are open, windows are glass). */
export function wallLoss(house: House, a: Point, b: Point, losses: Record<WallMaterial, number> = WALL_LOSS): WallHits {
  let loss = 0;
  const walls: string[] = [];
  for (const w of house.walls) {
    const u = segmentCross(a, b, w.a, w.b);
    if (u === null) continue;
    const along = u * Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const gap = house.openings.find((o) => o.wall === w.id && Math.abs(along - o.at) <= o.width / 2);
    if (gap?.kind === "door") continue;
    loss += gap ? losses.glass : losses[w.material];
    walls.push(w.id);
  }
  return { loss, walls };
}

/** Path gain without p0: what the model subtracts for distance and walls. */
function pathGain(house: House, n: number, from: Emitter, point: Point, height: number): number {
  const d = Math.max(MIN_DISTANCE, Math.hypot(point[0] - from.position[0], point[1] - from.position[1], height - from.height));
  return -10 * n * Math.log10(d) - wallLoss(house, from.position, point).loss;
}

export function emitters(house: House): Emitter[] {
  return accessPoints(house).map((d) => ({ id: d.id, position: d.position, height: deviceHeight(d) }));
}

export interface Prediction {
  rssi: number;
  /** The access point the client would hear best. */
  ap: string;
}

export function predict(
  house: House,
  model: Pick<PathModel, "n" | "p0">,
  point: Point,
  opts: { source?: Source; height?: number; from?: Emitter[] } = {},
): Prediction {
  const source = opts.source ?? "phone";
  const height = opts.height ?? SAMPLE_HEIGHT[source];
  const from = opts.from ?? emitters(house);
  if (!from.length) throw new Error("house has no router or access point");
  let best: Prediction = { rssi: -Infinity, ap: from[0].id };
  for (const e of from) {
    const rssi = model.p0[source] + pathGain(house, model.n, e, point, height);
    if (rssi > best.rssi) best = { rssi, ap: e.id };
  }
  return best;
}

const sampleHeight = (s: SignalSample) => s.height ?? SAMPLE_HEIGHT[s.source];

/**
 * Fits n (grid search 1.5..4.5) and p0 per source (closed form) to the samples.
 * Needs at least 2 samples and one access point.
 */
export function fitModel(house: House): PathModel {
  const from = emitters(house);
  if (!from.length) throw new Error("house has no router or access point");
  const samples = house.samples;
  if (samples.length < 2) throw new Error("need at least 2 signal samples");

  // Best AP gain per sample does not depend on p0 (same p0 for every AP).
  const hits = samples.map((s) => from.map((e) => ({ e, d: Math.max(MIN_DISTANCE, Math.hypot(s.position[0] - e.position[0], s.position[1] - e.position[1], sampleHeight(s) - e.height)), walls: wallLoss(house, e.position, s.position).loss })));

  let best: PathModel | null = null;
  for (let n = 1.5; n <= 4.5 + 1e-9; n += 0.05) {
    const gains = hits.map((h) => Math.max(...h.map(({ d, walls }) => -10 * n * Math.log10(d) - walls)));
    const mean = (src: Source) => {
      const r = samples.flatMap((s, i) => (s.source === src ? [s.rssi - gains[i]] : []));
      return r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
    };
    const bulb = mean("bulb");
    const phone = mean("phone");
    const p0: Record<Source, number> = {
      bulb: bulb ?? (phone as number) - DEFAULT_PHONE_GAIN,
      phone: phone ?? (bulb as number) + DEFAULT_PHONE_GAIN,
    };
    const sq = samples.reduce((acc, s, i) => acc + (s.rssi - p0[s.source] - gains[i]) ** 2, 0);
    const rmse = Math.sqrt(sq / samples.length);
    if (!best || rmse < best.rmse - 1e-9) best = { n: Math.round(n * 100) / 100, p0, rmse };
  }
  return best as PathModel;
}

export function roomAt(house: House, p: Point): string | null {
  return house.rooms.find((r) => pointInPolygon(p, r.polygon))?.id ?? null;
}

export interface HeatCell {
  x: number;
  y: number;
  room: string;
  /** dBm as a phone at hand height would see it. */
  rssi: number;
  ap: string;
}

export interface HeatMap {
  cell: number;
  origin: Point;
  cols: number;
  rows: number;
  cells: HeatCell[];
}

export interface HeatOptions {
  /** Cell size, meters. */
  cell?: number;
  /** How far a measurement pulls the map toward itself, meters. */
  radius?: number;
  from?: Emitter[];
}

/**
 * The heat map: model prediction for each cell inside a room, plus the
 * measured error of nearby samples in the same room (fades out by `radius`).
 */
export function heatMap(house: House, model: PathModel, opts: HeatOptions = {}): HeatMap {
  const cell = opts.cell ?? 0.25;
  const radius = opts.radius ?? 2.5;
  const from = opts.from ?? emitters(house);
  const b = bounds(house.rooms.flatMap((r) => r.polygon));
  const cols = Math.ceil((b.maxX - b.minX) / cell);
  const rows = Math.ceil((b.maxY - b.minY) / cell);

  const residuals = house.samples.map((s) => ({
    p: s.position,
    room: s.room ?? roomAt(house, s.position),
    r: s.rssi - predict(house, model, s.position, { source: s.source, height: sampleHeight(s), from }).rssi,
  }));

  const cells: HeatCell[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p: Point = [b.minX + (i + 0.5) * cell, b.minY + (j + 0.5) * cell];
      const room = roomAt(house, p);
      if (!room) continue;
      const base = predict(house, model, p, { from });
      let wsum = 0;
      let rsum = 0;
      let reach = 0;
      for (const s of residuals) {
        if (s.room !== room) continue;
        const d = Math.hypot(p[0] - s.p[0], p[1] - s.p[1]);
        if (d >= radius) continue;
        const w = 1 / Math.max(d, 0.25) ** 2;
        wsum += w;
        rsum += w * s.r;
        reach = Math.max(reach, 1 - d / radius);
      }
      const fix = wsum ? (rsum / wsum) * reach : 0;
      cells.push({ x: p[0], y: p[1], room, rssi: Math.round((base.rssi + fix) * 10) / 10, ap: base.ap });
    }
  }
  return { cell, origin: [b.minX, b.minY], cols, rows, cells };
}

export type SignalLevel = "excellent" | "good" | "fair" | "weak" | "dead";

/** Common Wi-Fi thresholds: -67 is the usual floor for calls and streaming. */
export function signalLevel(rssi: number): SignalLevel {
  if (rssi >= -60) return "excellent";
  if (rssi >= -67) return "good";
  if (rssi >= -75) return "fair";
  if (rssi >= -85) return "weak";
  return "dead";
}
