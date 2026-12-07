/**
 * House model: one floor plan in meters, with rooms, walls, doors/windows,
 * smart devices and Wi-Fi signal samples. Plain JSON, so the app, scripts and
 * other tools (GeoJSON, glTF) can share it.
 *
 * Coordinates: plan x to the right, plan y up (north-ish), meters.
 * Heights are meters above the floor.
 */

export type Point = [number, number];

export const ROOM_KINDS = ["room", "safe-room", "bathroom", "kitchen", "hall", "balcony", "stairs", "outdoor"] as const;
export type RoomKind = (typeof ROOM_KINDS)[number];

/** Wall materials. Safe-room (mamad) walls are reinforced concrete. */
export const WALL_MATERIALS = ["drywall", "block", "exterior", "concrete", "glass"] as const;
export type WallMaterial = (typeof WALL_MATERIALS)[number];

export const DEVICE_KINDS = ["light", "ac", "switch", "router", "extender", "access-point", "sensor", "other"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];

/** Devices that send Wi-Fi (the sources of the heat map). */
export const AP_KINDS: readonly DeviceKind[] = ["router", "extender", "access-point"];

export interface Room {
  id: string;
  name: string;
  kind: RoomKind;
  /** Floor outline, counter-clockwise or clockwise, not closed (last != first). */
  polygon: Point[];
}

export interface Wall {
  id: string;
  a: Point;
  b: Point;
  material: WallMaterial;
  /** Meters. Defaults by material. */
  thickness?: number;
}

export interface Opening {
  id: string;
  wall: string;
  kind: "door" | "window";
  /** Distance from the wall's `a` end to the opening's center, meters. */
  at: number;
  width: number;
}

export interface Device {
  id: string;
  name: string;
  kind: DeviceKind;
  room: string;
  position: Point;
  /** Meters above the floor. Defaults by kind. */
  height?: number;
  entityId?: string;
  ip?: string;
  mac?: string;
  /** Home Assistant sensor with this device's own Wi-Fi signal. */
  signalSensor?: string;
}

export interface SignalSample {
  position: Point;
  /** dBm, as the client sees the access point. */
  rssi: number;
  /** Who measured: a bulb (fixed, on the ceiling) or the phone (hand height). */
  source: "bulb" | "phone";
  height?: number;
  deviceId?: string;
  room?: string;
  /** Number of readings averaged. */
  n?: number;
  at?: string;
}

export interface House {
  version: 1;
  name: string;
  /** Ceiling height, meters. */
  ceiling: number;
  rooms: Room[];
  walls: Wall[];
  openings: Opening[];
  devices: Device[];
  samples: SignalSample[];
}

export const DEFAULT_THICKNESS: Record<WallMaterial, number> = {
  drywall: 0.1,
  block: 0.12,
  exterior: 0.25,
  concrete: 0.3,
  glass: 0.05,
};

export const DEFAULT_HEIGHT: Record<DeviceKind, number> = {
  light: 2.6,
  ac: 2.3,
  switch: 1.2,
  router: 1.0,
  extender: 0.4,
  "access-point": 2.5,
  sensor: 1.5,
  other: 1.0,
};

export const SAMPLE_HEIGHT = { bulb: 2.6, phone: 1.2 } as const;

export function deviceHeight(d: Device): number {
  return d.height ?? DEFAULT_HEIGHT[d.kind];
}

export function wallThickness(w: Wall): number {
  return w.thickness ?? DEFAULT_THICKNESS[w.material];
}

export function accessPoints(house: House): Device[] {
  return house.devices.filter((d) => AP_KINDS.includes(d.kind));
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isPoint = (v: unknown): v is Point => Array.isArray(v) && v.length === 2 && isNum(v[0]) && isNum(v[1]);
const isStr = (v: unknown): v is string => typeof v === "string" && v.length > 0;

/**
 * Checks a parsed house JSON. Returns the list of problems (empty = valid).
 * Problems are short English strings for scripts and logs.
 */
export function validateHouse(data: unknown): string[] {
  const errors: string[] = [];
  if (!data || typeof data !== "object") return ["house must be an object"];
  const h = data as Partial<House>;
  if (h.version !== 1) errors.push("version must be 1");
  if (!isStr(h.name)) errors.push("name is required");
  if (!isNum(h.ceiling) || h.ceiling <= 0) errors.push("ceiling must be a positive number");
  for (const key of ["rooms", "walls", "openings", "devices", "samples"] as const) {
    if (!Array.isArray(h[key])) errors.push(`${key} must be an array`);
  }
  if (errors.length) return errors;
  const house = h as House;

  const ids = new Set<string>();
  const unique = (id: unknown, where: string) => {
    if (!isStr(id)) errors.push(`${where}: id is required`);
    else if (ids.has(id)) errors.push(`${where}: duplicate id ${id}`);
    else ids.add(id);
  };

  const roomIds = new Set<string>();
  house.rooms.forEach((r, i) => {
    unique(r.id, `rooms[${i}]`);
    roomIds.add(r.id);
    if (!ROOM_KINDS.includes(r.kind)) errors.push(`room ${r.id}: unknown kind ${r.kind}`);
    if (!Array.isArray(r.polygon) || r.polygon.length < 3 || !r.polygon.every(isPoint)) {
      errors.push(`room ${r.id}: polygon needs 3+ points`);
    }
  });

  const wallLen = new Map<string, number>();
  house.walls.forEach((w, i) => {
    unique(w.id, `walls[${i}]`);
    if (!WALL_MATERIALS.includes(w.material)) errors.push(`wall ${w.id}: unknown material ${w.material}`);
    if (!isPoint(w.a) || !isPoint(w.b)) errors.push(`wall ${w.id}: a and b must be points`);
    else wallLen.set(w.id, Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]));
  });

  house.openings.forEach((o, i) => {
    unique(o.id, `openings[${i}]`);
    const len = wallLen.get(o.wall);
    if (len === undefined) errors.push(`opening ${o.id}: unknown wall ${o.wall}`);
    else if (!isNum(o.at) || !isNum(o.width) || o.width <= 0 || o.at - o.width / 2 < -1e-9 || o.at + o.width / 2 > len + 1e-9) {
      errors.push(`opening ${o.id}: does not fit on wall ${o.wall}`);
    }
  });

  house.devices.forEach((d, i) => {
    unique(d.id, `devices[${i}]`);
    if (!DEVICE_KINDS.includes(d.kind)) errors.push(`device ${d.id}: unknown kind ${d.kind}`);
    if (!roomIds.has(d.room)) errors.push(`device ${d.id}: unknown room ${d.room}`);
    if (!isPoint(d.position)) errors.push(`device ${d.id}: position must be a point`);
  });

  house.samples.forEach((s, i) => {
    if (!isPoint(s.position)) errors.push(`samples[${i}]: position must be a point`);
    if (!isNum(s.rssi) || s.rssi > 0 || s.rssi < -120) errors.push(`samples[${i}]: rssi must be -120..0 dBm`);
    if (s.source !== "bulb" && s.source !== "phone") errors.push(`samples[${i}]: source must be bulb or phone`);
  });

  return errors;
}
