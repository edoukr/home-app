/**
 * The house map on the smart-home page: how a room is painted, what a tap on it sends,
 * the floor plan as drawable shapes, and where the plan is loaded from.
 *
 * Privacy: the real plan is never in git. It lives in the Firestore doc `settings/house-plan`
 * (field `json`, the House as a JSON string). Tests and e2e (memory backend) use TEST_PLAN.
 */
import type { Db, Doc } from "@/lib/db";
import { centroid } from "@/lib/house/geometry";
import { validateHouse, wallThickness, type House, type Point } from "@/lib/house/model";
import { TEST_PLAN } from "@/lib/house/test-plan";
import type { AcView, Command, RoomView } from "@/lib/smart-home";

// ---------- Room paint ----------

export type Paint = "bright" | "dim" | "off" | "plain";

/** From this brightness (%) a lit room is "bright". A light that is on but not dimmable counts as bright. */
export const BRIGHT_FROM = 60;

/** Light yellow = bright, dark yellow = dimmed, plain = off. A room with no lights is plain too. */
export function roomPaint(room: Pick<RoomView, "lights">): Paint {
  if (room.lights.length === 0) return "plain";
  const lit = room.lights.filter((l) => l.on && l.available);
  if (lit.length === 0) return "off";
  const top = Math.max(...lit.map((l) => l.brightness ?? 100));
  return top >= BRIGHT_FROM ? "bright" : "dim";
}

/** What a tap on a room sends: any light on -> all off; all off -> all on. Lights that are not connected are skipped. */
export function roomToggleCommands(room: Pick<RoomView, "lights">): Command[] {
  const usable = room.lights.filter((l) => l.available);
  const turnOff = usable.some((l) => l.on);
  return usable.map((l) => ({ kind: turnOff ? "light.off" : "light.on", entity: l.id }));
}

/** True when the room has a light that can be switched, so a tap on it does something. */
export function roomTappable(room: Pick<RoomView, "lights">): boolean {
  return room.lights.some((l) => l.available);
}

/** "24°" for each AC that is on and has a target; the small line inside the room on the map. */
export function acTemps(acs: readonly Pick<AcView, "on" | "target">[], format: (v: number) => string): string[] {
  return acs.filter((a) => a.on && a.target !== null).map((a) => format(a.target!));
}

/** "אור אחד", "3 אורות", with the ones that are on: "2 מתוך 3 אורות". */
export function lightsLine(room: Pick<RoomView, "lights">): string {
  const total = room.lights.length;
  if (total === 0) return "";
  const on = room.lights.filter((l) => l.on).length;
  if (total === 1) return on ? "אור דולק" : "אור כבוי";
  return on === 0 ? `${total} אורות כבויים` : `${on} מתוך ${total} אורות דולקים`;
}

/** The small line of a room-list row: lights, then AC. "2 מתוך 3 אורות דולקים · מזגן 24°". */
export function roomLine(room: Pick<RoomView, "lights" | "acs">, format: (v: number) => string): string {
  const parts: string[] = [];
  const lights = lightsLine(room);
  if (lights) parts.push(lights);
  for (const a of room.acs) {
    if (!a.on) parts.push("מזגן כבוי");
    else parts.push(a.target === null ? "מזגן פועל" : `מזגן ${format(a.target)}`);
  }
  return parts.join(" · ");
}

// ---------- Floor plan ----------

/** Drawing units per meter. */
export const SCALE = 40;
const PAD = 8;

export type PlanRoom = { id: string; name: string; points: string; label: [number, number] };
export type PlanWall = { x1: number; y1: number; x2: number; y2: number; width: number };
export type PlanLayout = { width: number; height: number; rooms: PlanRoom[]; walls: PlanWall[] };

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * The plan as shapes for an SVG. y is flipped (plan y goes up, the screen goes down).
 * Walls are cut where a door is, so doors show as gaps. Windows stay as wall.
 */
export function planLayout(house: House): PlanLayout {
  const xs = [...house.rooms.flatMap((r) => r.polygon.map((p) => p[0])), ...house.walls.flatMap((w) => [w.a[0], w.b[0]])];
  const ys = [...house.rooms.flatMap((r) => r.polygon.map((p) => p[1])), ...house.walls.flatMap((w) => [w.a[1], w.b[1]])];
  const minX = Math.min(...xs);
  const maxY = Math.max(...ys);
  const to = ([x, y]: Point): [number, number] => [round((x - minX) * SCALE + PAD), round((maxY - y) * SCALE + PAD)];

  const rooms = house.rooms.map((r) => ({
    id: r.id,
    name: r.name,
    points: r.polygon.map((p) => to(p).join(",")).join(" "),
    label: to(centroid(r.polygon)),
  }));

  const walls: PlanWall[] = [];
  for (const w of house.walls) {
    const len = Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
    const gaps = house.openings
      .filter((o) => o.wall === w.id && o.kind === "door")
      .map((o) => [o.at - o.width / 2, o.at + o.width / 2] as const)
      .sort((p, q) => p[0] - q[0]);
    const pieces: (readonly [number, number])[] = [];
    let from = 0;
    for (const [start, end] of gaps) {
      if (start > from) pieces.push([from, start]);
      from = end;
    }
    if (from < len) pieces.push([from, len]);
    const at = (d: number): Point => [w.a[0] + ((w.b[0] - w.a[0]) * d) / len, w.a[1] + ((w.b[1] - w.a[1]) * d) / len];
    for (const [d1, d2] of pieces) {
      const [x1, y1] = to(at(d1));
      const [x2, y2] = to(at(d2));
      walls.push({ x1, y1, x2, y2, width: Math.max(2, round(wallThickness(w) * 16)) });
    }
  }

  const width = round(Math.max(...xs.map((x) => (x - minX) * SCALE)) + PAD * 2);
  const height = round((maxY - Math.min(...ys)) * SCALE + PAD * 2);
  return { width, height, rooms, walls };
}

// ---------- Where the plan comes from ----------

type PlanDoc = Doc & { json?: unknown };

/** Parse and check a stored plan. Anything wrong: null (the page just shows no map). */
export function parsePlan(json: unknown): House | null {
  if (typeof json !== "string") return null;
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return null;
  }
  return validateHouse(data).length === 0 ? (data as House) : null;
}

/**
 * The house plan from private storage. With no stored plan: the made-up test plan on the
 * memory backend (tests, e2e), nothing in production.
 */
export async function loadPlan(db: Db, env: Record<string, string | undefined> = process.env): Promise<House | null> {
  const doc = await db.repo<PlanDoc>("settings").get("house-plan");
  if (doc) return parsePlan(doc.json);
  return env.DATA_BACKEND === "memory" ? TEST_PLAN : null;
}
