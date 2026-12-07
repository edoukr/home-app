import { describe, expect, it } from "vitest";
import { accessPoints, deviceHeight, validateHouse, wallThickness, type House } from "./model.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";

const clone = (): House => structuredClone(SAMPLE_HOUSE);

describe("house model", () => {
  it("accepts the sample house", () => {
    expect(validateHouse(SAMPLE_HOUSE)).toEqual([]);
  });

  it("rejects non-objects and missing top-level fields", () => {
    expect(validateHouse(null)).toEqual(["house must be an object"]);
    expect(validateHouse("x")).toEqual(["house must be an object"]);
    expect(validateHouse({ version: 2, name: "", ceiling: 0 })).toEqual([
      "version must be 1",
      "name is required",
      "ceiling must be a positive number",
      "rooms must be an array",
      "walls must be an array",
      "openings must be an array",
      "devices must be an array",
      "samples must be an array",
    ]);
  });

  it("reports bad rooms, walls, openings, devices and samples", () => {
    const h = clone() as unknown as Record<string, Record<string, unknown>[]>;
    h.rooms.push({ id: "living", name: "dup", kind: "cave", polygon: [[0, 0], [1, 1]] });
    h.rooms.push({ name: "no id", kind: "room", polygon: [[0, 0], [1, 0], [1, 1]] });
    h.walls.push({ id: "bad", a: [0], b: [1, 1], material: "paper" });
    h.openings.push({ id: "o1", wall: "nope", kind: "door", at: 1, width: 1 });
    h.openings.push({ id: "o2", wall: "s", kind: "door", at: 9.8, width: 1 });
    h.openings.push({ id: "o3", wall: "s", kind: "door", at: 1, width: 0 });
    h.devices.push({ id: "d1", name: "x", kind: "toaster", room: "attic", position: [1] });
    h.samples.push({ position: [1], rssi: 5, source: "cat" });
    const errors = validateHouse(h);
    expect(errors).toEqual([
      "rooms[4]: duplicate id living",
      "room living: unknown kind cave",
      "room living: polygon needs 3+ points",
      "rooms[5]: id is required",
      "wall bad: unknown material paper",
      "wall bad: a and b must be points",
      "opening o1: unknown wall nope",
      "opening o2: does not fit on wall s",
      "opening o3: does not fit on wall s",
      "device d1: unknown kind toaster",
      "device d1: unknown room attic",
      "device d1: position must be a point",
      "samples[5]: position must be a point",
      "samples[5]: rssi must be -120..0 dBm",
      "samples[5]: source must be bulb or phone",
    ]);
  });

  it("fills default heights and thickness", () => {
    const d = SAMPLE_HOUSE.devices.find((x) => x.id === "router")!;
    expect(deviceHeight(d)).toBe(1);
    expect(deviceHeight({ ...d, height: 2 })).toBe(2);
    expect(wallThickness(SAMPLE_HOUSE.walls[0])).toBe(0.25);
    expect(wallThickness(SAMPLE_HOUSE.walls.find((w) => w.id === "living-bedroom")!)).toBe(0.1);
  });

  it("lists access points", () => {
    expect(accessPoints(SAMPLE_HOUSE).map((d) => d.id)).toEqual(["router", "extender"]);
  });
});
