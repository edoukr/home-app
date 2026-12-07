import { triangulate } from "./geometry.ts";
import { deviceHeight, wallThickness, type House, type Point } from "./model.ts";
import type { Recommendation } from "./recommend.ts";
import { LEVEL_COLOR } from "./export.ts";
import { signalLevel, type HeatMap } from "./signal.ts";

/**
 * Builds a binary glTF 2.0 (GLB) of the house: walls (doors and windows as
 * gaps), a floor per room, the Wi-Fi heat map as a colored floor layer, and a
 * marker per device. Nodes carry `extras` (room / device ids, Home Assistant
 * entity ids) so an app can link a click back to the data.
 *
 * Axes: glTF Y is up. Plan x -> X, plan y -> -Z, height -> Y. Meters.
 */

const DOOR_TOP = 2.1;
const SILL = 0.9;
const WINDOW_TOP = 2.1;

type Vec3 = [number, number, number];

interface Geo {
  pos: number[];
  nrm: number[];
  col?: number[];
  idx: number[];
}

const geo = (withColor = false): Geo => ({ pos: [], nrm: [], idx: [], ...(withColor && { col: [] }) });

/** sRGB hex to linear RGB (glTF vertex colors and base colors are linear). */
export function hexToLinear(hex: string): Vec3 {
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return v.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)) as Vec3;
}

const P = (x: number, y: number, h: number): Vec3 => [x, h, -y];

function quad(g: Geo, a: Vec3, b: Vec3, c: Vec3, d: Vec3, n: Vec3, color?: Vec3) {
  const base = g.pos.length / 3;
  for (const v of [a, b, c, d]) {
    g.pos.push(...v);
    g.nrm.push(...n);
    if (color && g.col) g.col.push(...color);
  }
  g.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/** A box along the wall from distance t0 to t1, heights z0..z1. */
function wallBox(g: Geo, a: Point, b: Point, t0: number, t1: number, z0: number, z1: number, thick: number) {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const ux = (b[0] - a[0]) / len;
  const uy = (b[1] - a[1]) / len;
  const nx = -uy * (thick / 2);
  const ny = ux * (thick / 2);
  const s: Point = [a[0] + ux * t0, a[1] + uy * t0];
  const e: Point = [a[0] + ux * t1, a[1] + uy * t1];
  // Plan corners: s-left, e-left, e-right, s-right ("left" = +normal side).
  const c = [
    [s[0] + nx, s[1] + ny],
    [e[0] + nx, e[1] + ny],
    [e[0] - nx, e[1] - ny],
    [s[0] - nx, s[1] - ny],
  ] as Point[];
  const lo = c.map((p) => P(p[0], p[1], z0));
  const hi = c.map((p) => P(p[0], p[1], z1));
  const nL: Vec3 = [-uy, 0, -ux];
  const nR: Vec3 = [uy, 0, ux];
  const nS: Vec3 = [-ux, 0, uy];
  const nE: Vec3 = [ux, 0, -uy];
  quad(g, lo[0], hi[0], hi[1], lo[1], nL); // left face
  quad(g, lo[2], hi[2], hi[3], lo[3], nR); // right face
  quad(g, lo[3], hi[3], hi[0], lo[0], nS); // start cap
  quad(g, lo[1], hi[1], hi[2], lo[2], nE); // end cap
  quad(g, hi[0], hi[3], hi[2], hi[1], [0, 1, 0]); // top
  quad(g, lo[0], lo[1], lo[2], lo[3], [0, -1, 0]); // bottom
}

/** Solid pieces of a wall: full height between openings, lintels and sills around them. */
export function wallPieces(house: House, wallId: string): { t0: number; t1: number; z0: number; z1: number }[] {
  const w = house.walls.find((x) => x.id === wallId)!;
  const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  const h = house.ceiling;
  const ops = house.openings.filter((o) => o.wall === wallId).sort((a, b) => a.at - b.at);
  const out: { t0: number; t1: number; z0: number; z1: number }[] = [];
  let from = 0;
  for (const o of ops) {
    const a = o.at - o.width / 2;
    const b = o.at + o.width / 2;
    if (a > from + 1e-6) out.push({ t0: from, t1: a, z0: 0, z1: h });
    const top = o.kind === "door" ? DOOR_TOP : WINDOW_TOP;
    if (top < h) out.push({ t0: a, t1: b, z0: top, z1: h });
    if (o.kind === "window") out.push({ t0: a, t1: b, z0: 0, z1: SILL });
    from = b;
  }
  if (len > from + 1e-6) out.push({ t0: from, t1: len, z0: 0, z1: h });
  return out;
}

/** A small octahedron marker with flat normals. */
function octahedron(r: number): Geo {
  const g = geo();
  const v: Vec3[] = [
    [r, 0, 0],
    [-r, 0, 0],
    [0, r, 0],
    [0, -r, 0],
    [0, 0, r],
    [0, 0, -r],
  ];
  const faces = [
    [0, 2, 4],
    [4, 2, 1],
    [1, 2, 5],
    [5, 2, 0],
    [4, 3, 0],
    [1, 3, 4],
    [5, 3, 1],
    [0, 3, 5],
  ];
  for (const [i, j, k] of faces) {
    const [a, b, c] = [v[i], v[j], v[k]];
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const w = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(n[0], n[1], n[2]);
    const base = g.pos.length / 3;
    for (const p of [a, b, c]) {
      g.pos.push(...p);
      g.nrm.push(n[0] / l, n[1] / l, n[2] / l);
    }
    g.idx.push(base, base + 1, base + 2);
  }
  return g;
}

interface Doc {
  asset: { version: string; generator: string };
  extensionsUsed: string[];
  scene: number;
  scenes: { name: string; nodes: number[] }[];
  nodes: Record<string, unknown>[];
  meshes: Record<string, unknown>[];
  materials: Record<string, unknown>[];
  accessors: Record<string, unknown>[];
  bufferViews: Record<string, unknown>[];
  buffers: { byteLength: number }[];
}

class Builder {
  doc: Doc = {
    asset: { version: "2.0", generator: "home-app house model" },
    extensionsUsed: ["KHR_materials_unlit"],
    scene: 0,
    scenes: [{ name: "house", nodes: [] }],
    nodes: [],
    meshes: [],
    materials: [],
    accessors: [],
    bufferViews: [],
    buffers: [{ byteLength: 0 }],
  };
  chunks: Uint8Array[] = [];
  offset = 0;

  /** All data is float32 or uint32, so every view stays 4-byte aligned. */
  private view(bytes: Uint8Array, target: number): number {
    this.chunks.push(bytes);
    this.doc.bufferViews.push({ buffer: 0, byteOffset: this.offset, byteLength: bytes.byteLength, target });
    this.offset += bytes.byteLength;
    return this.doc.bufferViews.length - 1;
  }

  private vec3(data: number[], withBounds: boolean): number {
    const arr = new Float32Array(data);
    const bv = this.view(new Uint8Array(arr.buffer), 34962);
    const acc: Record<string, unknown> = { bufferView: bv, componentType: 5126, count: data.length / 3, type: "VEC3" };
    if (withBounds) {
      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < arr.length; i++) {
        min[i % 3] = Math.min(min[i % 3], arr[i]);
        max[i % 3] = Math.max(max[i % 3], arr[i]);
      }
      acc.min = min;
      acc.max = max;
    }
    this.doc.accessors.push(acc);
    return this.doc.accessors.length - 1;
  }

  material(name: string, hex: string, opts: { unlit?: boolean; vertexColors?: boolean; alpha?: number } = {}): number {
    const [r, g, b] = opts.vertexColors ? [1, 1, 1] : hexToLinear(hex);
    this.doc.materials.push({
      name,
      pbrMetallicRoughness: { baseColorFactor: [r, g, b, opts.alpha ?? 1], metallicFactor: 0, roughnessFactor: 0.9 },
      ...(opts.alpha !== undefined && { alphaMode: "BLEND" }),
      ...(opts.unlit && { extensions: { KHR_materials_unlit: {} } }),
      doubleSided: true,
    });
    return this.doc.materials.length - 1;
  }

  mesh(name: string, g: Geo, material: number): number {
    const attributes: Record<string, number> = { POSITION: this.vec3(g.pos, true), NORMAL: this.vec3(g.nrm, false) };
    if (g.col) attributes.COLOR_0 = this.vec3(g.col, false);
    const idx = new Uint32Array(g.idx);
    const bv = this.view(new Uint8Array(idx.buffer), 34963);
    this.doc.accessors.push({ bufferView: bv, componentType: 5125, count: idx.length, type: "SCALAR" });
    this.doc.meshes.push({ name, primitives: [{ attributes, indices: this.doc.accessors.length - 1, material }] });
    return this.doc.meshes.length - 1;
  }

  node(n: Record<string, unknown>, parent?: number): number {
    this.doc.nodes.push(n);
    const i = this.doc.nodes.length - 1;
    if (parent === undefined) this.doc.scenes[0].nodes.push(i);
    else ((this.doc.nodes[parent].children ??= []) as number[]).push(i);
    return i;
  }

  glb(): Uint8Array {
    this.doc.buffers[0].byteLength = this.offset;
    const raw = new TextEncoder().encode(JSON.stringify(this.doc));
    // JSON chunk is padded with spaces to 4 bytes.
    const jsonBytes = new Uint8Array(raw.byteLength + ((4 - (raw.byteLength % 4)) % 4)).fill(0x20);
    jsonBytes.set(raw);
    const total = 12 + 8 + jsonBytes.byteLength + 8 + this.offset;
    const out = new Uint8Array(total);
    const dv = new DataView(out.buffer);
    dv.setUint32(0, 0x46546c67, true); // "glTF"
    dv.setUint32(4, 2, true);
    dv.setUint32(8, total, true);
    dv.setUint32(12, jsonBytes.byteLength, true);
    dv.setUint32(16, 0x4e4f534a, true); // "JSON"
    out.set(jsonBytes, 20);
    let at = 20 + jsonBytes.byteLength;
    dv.setUint32(at, this.offset, true);
    dv.setUint32(at + 4, 0x004e4942, true); // "BIN"
    at += 8;
    for (const c of this.chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    return out;
  }
}

const DEVICE_COLOR: Record<string, string> = {
  light: "#f2a600",
  ac: "#00b894",
  router: "#191919",
  extender: "#666666",
  "access-point": "#666666",
};

export function toGlb(house: House, heat: HeatMap | null, recommendations: Recommendation[] = []): Uint8Array {
  const b = new Builder();
  const root = b.node({ name: house.name, extras: { units: "m", ceiling: house.ceiling } });

  const wallMat = b.material("wall", "#e7e7e7");
  const concreteMat = b.material("wall-concrete", "#8a8a8a");
  const floorMat = b.material("floor", "#f9f9f9");

  const walls = b.node({ name: "walls" }, root);
  for (const w of house.walls) {
    const g = geo();
    for (const p of wallPieces(house, w.id)) wallBox(g, w.a, w.b, p.t0, p.t1, p.z0, p.z1, wallThickness(w));
    if (!g.idx.length) continue;
    const m = b.mesh(`wall-${w.id}`, g, w.material === "concrete" ? concreteMat : wallMat);
    b.node({ name: `wall-${w.id}`, mesh: m, extras: { wallId: w.id, material: w.material } }, walls);
  }

  const rooms = b.node({ name: "rooms" }, root);
  for (const r of house.rooms) {
    const g = geo();
    const base = 0;
    for (const p of r.polygon) {
      g.pos.push(...P(p[0], p[1], 0));
      g.nrm.push(0, 1, 0);
    }
    for (const [i, j, k] of triangulate(r.polygon)) g.idx.push(base + i, base + j, base + k);
    const m = b.mesh(`floor-${r.id}`, g, floorMat);
    b.node({ name: `room-${r.id}`, mesh: m, extras: { roomId: r.id, name: r.name, kind: r.kind } }, rooms);
  }

  if (heat && heat.cells.length) {
    const g = geo(true);
    const h = heat.cell / 2;
    for (const c of heat.cells) {
      const col = hexToLinear(LEVEL_COLOR[signalLevel(c.rssi)]);
      quad(g, P(c.x - h, c.y - h, 0.01), P(c.x + h, c.y - h, 0.01), P(c.x + h, c.y + h, 0.01), P(c.x - h, c.y + h, 0.01), [0, 1, 0], col);
    }
    const m = b.mesh("wifi-heatmap", g, b.material("wifi-heatmap", "#ffffff", { unlit: true, vertexColors: true }));
    b.node({ name: "wifi-heatmap", mesh: m, extras: { cell: heat.cell, unit: "dBm" } }, root);
  }

  const devices = b.node({ name: "devices" }, root);
  const marker = octahedron(0.12);
  const meshByKind = new Map<string, number>();
  for (const d of house.devices) {
    let m = meshByKind.get(d.kind);
    if (m === undefined) {
      m = b.mesh(`marker-${d.kind}`, marker, b.material(`device-${d.kind}`, DEVICE_COLOR[d.kind] ?? "#257de0"));
      meshByKind.set(d.kind, m);
    }
    b.node(
      {
        name: d.id,
        mesh: m,
        translation: P(d.position[0], d.position[1], deviceHeight(d)),
        extras: { deviceId: d.id, name: d.name, kind: d.kind, room: d.room, ...(d.entityId && { entityId: d.entityId }) },
      },
      devices,
    );
  }

  if (recommendations.length) {
    const sug = b.node({ name: "suggested-access-points" }, root);
    const m = b.mesh("marker-suggested", octahedron(0.2), b.material("suggested", "#f47230", { alpha: 0.8 }));
    recommendations.forEach((r, i) =>
      b.node({ name: `suggested-${i + 1}`, mesh: m, translation: P(r.position[0], r.position[1], r.kind === "wired-ap" ? 2.4 : 1.0), extras: { ...r } }, sug),
    );
  }

  return b.glb();
}
