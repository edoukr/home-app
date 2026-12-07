import { describe, expect, it } from "vitest";
import type { House } from "./model.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";
import { DEFAULT_PHONE_GAIN, emitters, fitModel, heatMap, predict, roomAt, signalLevel, wallLoss, WALL_LOSS } from "./signal.ts";

const clone = (): House => structuredClone(SAMPLE_HOUSE);
const model = { n: 2, p0: { bulb: -40, phone: -34 } };

describe("wall loss", () => {
  it("counts walls crossed, skips doors, uses glass for windows", () => {
    // Router to mamad center: through the concrete wall, not the door.
    expect(wallLoss(SAMPLE_HOUSE, [9.5, 0.5], [8, 6])).toEqual({ loss: WALL_LOSS.concrete, walls: ["office-mamad"] });
    // Through the office door (wall at x=6, door centered at y=2).
    expect(wallLoss(SAMPLE_HOUSE, [8, 2], [4, 2]).loss).toBe(0);
    // Through the living-room window from outside.
    expect(wallLoss(SAMPLE_HOUSE, [3, -1], [3, 1]).loss).toBe(WALL_LOSS.glass);
    // Through solid exterior wall.
    expect(wallLoss(SAMPLE_HOUSE, [8, -1], [8, 1])).toEqual({ loss: WALL_LOSS.exterior, walls: ["s"] });
    // Custom loss table.
    expect(wallLoss(SAMPLE_HOUSE, [8, -1], [8, 1], { ...WALL_LOSS, exterior: 1 }).loss).toBe(1);
  });
});

describe("predict", () => {
  it("takes the strongest access point and defaults to phone height", () => {
    const near = predict(SAMPLE_HOUSE, model, [9, 1]);
    expect(near.ap).toBe("router");
    const living = predict(SAMPLE_HOUSE, model, [1, 2.5]);
    expect(living.ap).toBe("extender");
    expect(predict(SAMPLE_HOUSE, model, [9, 1], { source: "bulb" }).rssi).toBeLessThan(near.rssi);
    expect(predict(SAMPLE_HOUSE, model, [9.5, 0.5], { height: 1 }).rssi).toBeCloseTo(-34 - 20 * Math.log10(0.5));
  });

  it("fails without access points", () => {
    const h = clone();
    h.devices = h.devices.filter((d) => d.kind === "light");
    expect(() => predict(h, model, [1, 1])).toThrow("no router");
    expect(() => fitModel(h)).toThrow("no router");
    expect(emitters(h)).toEqual([]);
  });
});

describe("fitModel", () => {
  it("fits n and p0 per source to the samples", () => {
    const m = fitModel(SAMPLE_HOUSE);
    expect(m.n).toBeGreaterThanOrEqual(1.5);
    expect(m.n).toBeLessThanOrEqual(4.5);
    expect(m.rmse).toBeLessThan(8);
    expect(m.p0.phone).not.toBe(m.p0.bulb + DEFAULT_PHONE_GAIN); // both sources measured
  });

  it("recovers a known model from exact samples", () => {
    const h = clone();
    const truth = { n: 3, p0: { bulb: -38, phone: -32 } };
    h.samples = h.samples.map((s) => ({ ...s, rssi: Math.round(predict(h, truth, s.position, { source: s.source }).rssi * 100) / 100 }));
    const m = fitModel(h);
    expect(m.n).toBeCloseTo(3, 1);
    expect(m.p0.bulb).toBeCloseTo(-38, 0);
    expect(m.rmse).toBeLessThan(0.1);
  });

  it("guesses the missing source from the other one", () => {
    const bulbs = clone();
    bulbs.samples = bulbs.samples.filter((s) => s.source === "bulb");
    const a = fitModel(bulbs);
    expect(a.p0.phone).toBeCloseTo(a.p0.bulb + DEFAULT_PHONE_GAIN);
    const phones = clone();
    phones.samples = [
      { position: [8, 2], rssi: -45, source: "phone" },
      { position: [3, 6.5], rssi: -66, source: "phone", height: 1 },
    ];
    const b = fitModel(phones);
    expect(b.p0.bulb).toBeCloseTo(b.p0.phone - DEFAULT_PHONE_GAIN);
  });

  it("needs two samples", () => {
    const h = clone();
    h.samples = h.samples.slice(0, 1);
    expect(() => fitModel(h)).toThrow("at least 2");
  });
});

describe("heatMap", () => {
  it("covers every room and honors measurements in the same room", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const heat = heatMap(SAMPLE_HOUSE, m, { cell: 0.5 });
    expect(heat.cols).toBe(20);
    expect(heat.rows).toBe(16);
    expect(new Set(heat.cells.map((c) => c.room))).toEqual(new Set(["living", "office", "mamad", "bedroom"]));
    const mamad = heat.cells.filter((c) => c.room === "mamad");
    const office = heat.cells.filter((c) => c.room === "office");
    const avg = (v: { rssi: number }[]) => v.reduce((s, c) => s + c.rssi, 0) / v.length;
    expect(avg(mamad)).toBeLessThan(avg(office) - 15);
    // Close to the mamad bulb the map follows its measurement (phone-equivalent).
    const atBulb = mamad.find((c) => c.x === 8.25 && c.y === 6.25)!;
    expect(Math.abs(atBulb.rssi - (-86 + m.p0.phone - m.p0.bulb))).toBeLessThan(4);
  });

  it("works with defaults and without samples in range", () => {
    const h = clone();
    h.samples = h.samples.map((s) => ({ ...s, room: undefined }));
    h.rooms = h.rooms.filter((r) => r.id !== "bedroom"); // leaves cells outside any room
    const heat = heatMap(h, fitModel(h), { radius: 0.1 });
    expect(heat.cell).toBe(0.25);
    expect(heat.cells.length).toBe(40 * 32 - 24 * 12);
  });

  it("finds the room at a point", () => {
    expect(roomAt(SAMPLE_HOUSE, [1, 1])).toBe("living");
    expect(roomAt(SAMPLE_HOUSE, [20, 20])).toBeNull();
  });
});

describe("signalLevel", () => {
  it("maps dBm to levels", () => {
    expect([-50, -60, -65, -70, -80, -90].map(signalLevel)).toEqual(["excellent", "excellent", "good", "fair", "weak", "dead"]);
  });
});
