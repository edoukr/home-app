import { centroid } from "./geometry.ts";
import type { House, Point } from "./model.ts";
import { emitters, predict, signalLevel, type Emitter, type HeatMap, type PathModel, type SignalLevel } from "./signal.ts";

export interface RoomSignal {
  room: string;
  name: string;
  /** Median dBm over the room's cells. */
  median: number;
  min: number;
  /** Share of the room's cells below the target (0..1). */
  weakShare: number;
  level: SignalLevel;
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Signal summary per room, weakest first. Rooms with no cells are left out. */
export function roomSignals(house: House, heat: HeatMap, target = -67): RoomSignal[] {
  const out: RoomSignal[] = [];
  for (const r of house.rooms) {
    const v = heat.cells.filter((c) => c.room === r.id).map((c) => c.rssi);
    if (!v.length) continue;
    const med = median(v);
    out.push({
      room: r.id,
      name: r.name,
      median: med,
      min: Math.min(...v),
      weakShare: v.filter((x) => x < target).length / v.length,
      level: signalLevel(med),
    });
  }
  return out.sort((a, b) => a.median - b.median);
}

export interface Recommendation {
  /** wired-ap: a cable from the router (needed behind concrete). mesh-node: wireless, needs backhaul. */
  kind: "wired-ap" | "mesh-node";
  room: string;
  position: Point;
  /** Why: the room is a concrete safe room, or general coverage. */
  reason: "concrete" | "coverage";
  /** Signal from the existing network at this spot (for a mesh node: its backhaul), dBm. */
  backhaul: number;
  /** Cells that move from below target to target or better. */
  fixedCells: number;
  /** Median of the target rooms before and after, dBm. */
  before: number;
  after: number;
}

export interface RecommendOptions {
  /** dBm a room should reach. */
  target?: number;
  /** A wireless mesh node needs at least this from the existing network. */
  backhaulMin?: number;
  maxMeshNodes?: number;
  /** Ignore mesh spots that fix fewer cells than this. */
  minFixedCells?: number;
  /** Mesh candidate spacing, in cells. */
  stride?: number;
}

/**
 * Where to add access points:
 * 1. Each weak safe room (concrete walls) gets a wired access point inside,
 *    because no wireless signal, mesh backhaul included, goes through well.
 * 2. Then, greedily, mesh nodes at spots with good backhaul that fix the most
 *    weak cells elsewhere.
 * The heat map's cells are updated with each pick (best of old and new).
 */
export function recommend(house: House, model: PathModel, heat: HeatMap, opts: RecommendOptions = {}): Recommendation[] {
  const target = opts.target ?? -67;
  const backhaulMin = opts.backhaulMin ?? -65;
  const maxMeshNodes = opts.maxMeshNodes ?? 2;
  const minFixedCells = opts.minFixedCells ?? 8;
  const stride = opts.stride ?? 2;

  const cells = heat.cells.map((c) => ({ ...c }));
  const existing = emitters(house);
  const out: Recommendation[] = [];
  const roomOf = new Map(house.rooms.map((r) => [r.id, r]));

  const apply = (e: Emitter, onlyRoom?: string) => {
    let fixed = 0;
    for (const c of cells) {
      if (onlyRoom && c.room !== onlyRoom) continue;
      const p = predict(house, model, [c.x, c.y], { from: [e] }).rssi;
      if (c.rssi < target && p >= target) fixed++;
      if (p > c.rssi) c.rssi = p;
    }
    return fixed;
  };

  for (const r of roomSignals(house, heat, target)) {
    const room = roomOf.get(r.room)!;
    if (room.kind !== "safe-room" || r.median >= target) continue;
    const at = centroid(room.polygon);
    const e: Emitter = { id: `wired-${room.id}`, position: at, height: 2.4 };
    const backhaul = predict(house, model, at, { from: existing }).rssi;
    const fixed = apply(e, room.id);
    const after = median(cells.filter((c) => c.room === room.id).map((c) => c.rssi));
    out.push({ kind: "wired-ap", room: room.id, position: at, reason: "concrete", backhaul, fixedCells: fixed, before: r.median, after });
  }

  for (let k = 0; k < maxMeshNodes; k++) {
    const weak = cells.filter((c) => c.rssi < target && roomOf.get(c.room)!.kind !== "safe-room");
    if (!weak.length) break;
    let best: { e: Emitter; fixed: number; backhaul: number; room: string } | null = null;
    heat.cells.forEach((c, i) => {
      const col = Math.round((c.x - heat.origin[0]) / heat.cell - 0.5);
      const row = Math.round((c.y - heat.origin[1]) / heat.cell - 0.5);
      if (col % stride || row % stride || roomOf.get(c.room)!.kind === "safe-room") return;
      const backhaul = predict(house, model, [c.x, c.y], { from: existing }).rssi;
      if (backhaul < backhaulMin) return;
      const e: Emitter = { id: `mesh-${k + 1}`, position: [c.x, c.y], height: 1.0 };
      const fixed = weak.filter((w) => predict(house, model, [w.x, w.y], { from: [e] }).rssi >= target).length;
      if (!best || fixed > best.fixed) best = { e, fixed, backhaul, room: cells[i].room };
    });
    const pick = best as { e: Emitter; fixed: number; backhaul: number; room: string } | null;
    if (!pick || pick.fixed < minFixedCells) break;
    const rooms = new Set(weak.map((w) => w.room));
    const inRooms = () => cells.filter((c) => rooms.has(c.room)).map((c) => c.rssi);
    const before = median(inRooms());
    apply(pick.e);
    out.push({ kind: "mesh-node", room: pick.room, position: pick.e.position, reason: "coverage", backhaul: pick.backhaul, fixedCells: pick.fixed, before, after: median(inRooms()) });
  }
  return out;
}
