import { describe, expect, it } from "vitest";
import { createMemoryDb } from "./db/memory";
import { validateHouse, type House } from "./house/model";
import { TEST_PLAN } from "./house/test-plan";
import type { AcView, LightView } from "./smart-home";
import {
  acTemps,
  lightsLine,
  loadPlan,
  parsePlan,
  planLayout,
  roomLine,
  roomPaint,
  roomTappable,
  roomToggleCommands,
} from "./smart-home-map";

const light = (id: string, over: Partial<LightView> = {}): LightView => ({
  id,
  name: id,
  on: false,
  brightness: null,
  dimmable: true,
  available: true,
  ...over,
});
const ac = (over: Partial<AcView> = {}): AcView => ({
  id: "climate.a",
  name: "מזגן",
  on: false,
  mode: "",
  target: 24,
  min: 16,
  max: 30,
  step: 1,
  modes: [],
  fan: "",
  fans: [],
  available: true,
  ...over,
});
const deg = (v: number) => `${v}°`;

describe("roomPaint", () => {
  it.each([
    ["no devices at all", [], "plain"],
    ["all off", [light("a"), light("b")], "off"],
    ["one on at 100%", [light("a", { on: true, brightness: 100 }), light("b")], "bright"],
    ["on at exactly 60%", [light("a", { on: true, brightness: 60 })], "bright"],
    ["on at 59%", [light("a", { on: true, brightness: 59 })], "dim"],
    ["on at 10%", [light("a", { on: true, brightness: 10 })], "dim"],
    ["on, not dimmable (no brightness)", [light("a", { on: true, dimmable: false })], "bright"],
    ["dim plus bright: the brightest counts", [light("a", { on: true, brightness: 20 }), light("b", { on: true, brightness: 90 })], "bright"],
    ["on but not connected", [light("a", { on: true, brightness: 90, available: false })], "off"],
  ] as const)("%s", (_name, lights, expected) => {
    expect(roomPaint({ lights: [...lights] })).toBe(expected);
  });
});

describe("roomToggleCommands", () => {
  it("turns everything off when any light is on", () => {
    const room = { lights: [light("a", { on: true }), light("b")] };
    expect(roomToggleCommands(room)).toEqual([
      { kind: "light.off", entity: "a" },
      { kind: "light.off", entity: "b" },
    ]);
  });

  it("turns everything on when all are off, skipping lights that are not connected", () => {
    const room = { lights: [light("a"), light("b", { available: false }), light("c")] };
    expect(roomToggleCommands(room)).toEqual([
      { kind: "light.on", entity: "a" },
      { kind: "light.on", entity: "c" },
    ]);
  });

  it("sends nothing for a room without lights", () => {
    expect(roomToggleCommands({ lights: [] })).toEqual([]);
  });

  it("knows when a tap does something", () => {
    expect(roomTappable({ lights: [] })).toBe(false);
    expect(roomTappable({ lights: [light("a", { available: false })] })).toBe(false);
    expect(roomTappable({ lights: [light("a")] })).toBe(true);
  });
});

describe("room texts", () => {
  it("lists the AC temperatures that are on", () => {
    expect(acTemps([ac({ on: true, target: 24 }), ac({ on: false }), ac({ on: true, target: null })], deg)).toEqual(["24°"]);
  });

  it.each([
    [[], ""],
    [[light("a")], "אור כבוי"],
    [[light("a", { on: true })], "אור דולק"],
    [[light("a"), light("b")], "2 אורות כבויים"],
    [[light("a", { on: true }), light("b"), light("c")], "1 מתוך 3 אורות דולקים"],
  ])("lights line %#", (lights, expected) => {
    expect(lightsLine({ lights })).toBe(expected);
  });

  it("writes the row line: lights, then each AC", () => {
    const lights = [light("a", { on: true }), light("b")];
    expect(roomLine({ lights, acs: [ac({ on: true })] }, deg)).toBe("1 מתוך 2 אורות דולקים · מזגן 24°");
    expect(roomLine({ lights: [], acs: [ac()] }, deg)).toBe("מזגן כבוי");
    expect(roomLine({ lights: [], acs: [ac({ on: true, target: null })] }, deg)).toBe("מזגן פועל");
    expect(roomLine({ lights: [], acs: [] }, deg)).toBe("");
  });
});

describe("planLayout", () => {
  const layout = planLayout(TEST_PLAN);

  it("draws every room, with its name position", () => {
    expect(layout.rooms.map((r) => r.id)).toEqual(["living", "kitchen", "bedroom", "office"]);
    expect(layout.rooms[0].points).toBe("8,248 208,248 208,88 8,88");
    expect(layout.rooms[0].label).toEqual([108, 168]);
    expect(layout.width).toBe(8 * 40 + 16);
    expect(layout.height).toBe(6 * 40 + 16);
  });

  it("cuts a wall where a door is, not where a window is", () => {
    // living-kitchen wall: 4 m, door of 1 m at 2 m -> two pieces.
    const wall = layout.walls.filter((w) => w.x1 === 208 && w.x2 === 208);
    expect(wall.map((w) => [w.y1, w.y2])).toEqual([
      [248, 188],
      [148, 88],
    ]);
    // the south wall has a window only: one piece, full length.
    expect(layout.walls.filter((w) => w.y1 === 248 && w.y2 === 248)).toHaveLength(1);
  });

  it("keeps a door at the very start or end of a wall", () => {
    const house: House = {
      ...TEST_PLAN,
      walls: [{ id: "x", a: [0, 0], b: [4, 0], material: "block" as const }],
      openings: [
        { id: "a", wall: "x", kind: "door" as const, at: 0.5, width: 1 },
        { id: "b", wall: "x", kind: "door" as const, at: 3.5, width: 1 },
      ],
    };
    const walls = planLayout(house).walls;
    expect(walls).toHaveLength(1);
    expect(walls[0].x1).toBeLessThan(walls[0].x2);
  });

  it("gives a wall a visible width", () => {
    expect(layout.walls.every((w) => w.width >= 2)).toBe(true);
  });
});

describe("loading the plan", () => {
  it("the test plan is a valid house", () => {
    expect(validateHouse(TEST_PLAN)).toEqual([]);
  });

  it("parses a stored plan, and rejects anything else", () => {
    expect(parsePlan(JSON.stringify(TEST_PLAN))).toEqual(TEST_PLAN);
    expect(parsePlan(undefined)).toBeNull();
    expect(parsePlan("{nope")).toBeNull();
    expect(parsePlan(JSON.stringify({ version: 1 }))).toBeNull();
  });

  it("uses the stored plan first", async () => {
    const db = createMemoryDb();
    const stored = { ...TEST_PLAN, name: "Stored" };
    await db.repo<{ id: string; json: string }>("settings").set("house-plan", { json: JSON.stringify(stored) });
    expect((await loadPlan(db, { DATA_BACKEND: "memory" }))?.name).toBe("Stored");
  });

  it("a broken stored plan gives no map", async () => {
    const db = createMemoryDb();
    await db.repo<{ id: string; json: string }>("settings").set("house-plan", { json: "oops" });
    expect(await loadPlan(db, { DATA_BACKEND: "memory" })).toBeNull();
  });

  it("with nothing stored: the test plan on the memory backend, nothing in production", async () => {
    const db = createMemoryDb();
    expect(await loadPlan(db, { DATA_BACKEND: "memory" })).toBe(TEST_PLAN);
    expect(await loadPlan(db, {})).toBeNull();
  });
});
