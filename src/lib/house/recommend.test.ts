import { describe, expect, it } from "vitest";
import type { House } from "./model.ts";
import { recommend, roomSignals } from "./recommend.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";
import { fitModel, heatMap } from "./signal.ts";

const clone = (): House => structuredClone(SAMPLE_HOUSE);

describe("roomSignals", () => {
  it("summarizes rooms weakest first", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const rooms = roomSignals(SAMPLE_HOUSE, heatMap(SAMPLE_HOUSE, m, { cell: 0.5 }));
    expect(rooms[0].room).toBe("mamad");
    expect(rooms[0].weakShare).toBeGreaterThan(0.5);
    expect(rooms.at(-1)!.median).toBeGreaterThan(rooms[0].median);
    expect(rooms.every((r) => r.min <= r.median)).toBe(true);
  });

  it("skips rooms with no cells and handles odd/even counts", () => {
    const heat = {
      cell: 1,
      origin: [0, 0] as [number, number],
      cols: 1,
      rows: 1,
      cells: [
        { x: 0, y: 0, room: "living", rssi: -50, ap: "router" },
        { x: 1, y: 0, room: "living", rssi: -60, ap: "router" },
        { x: 0, y: 1, room: "office", rssi: -70, ap: "router" },
      ],
    };
    const rooms = roomSignals(SAMPLE_HOUSE, heat);
    expect(rooms.map((r) => [r.room, r.median])).toEqual([
      ["office", -70],
      ["living", -55],
    ]);
  });
});

describe("recommend", () => {
  it("puts a wired AP in a weak safe room, then mesh nodes for the rest", () => {
    const h = clone();
    // Make the bedroom weak too: remove the extender.
    h.devices = h.devices.filter((d) => d.id !== "extender");
    const m = fitModel(h);
    const heat = heatMap(h, m, { cell: 0.5 });
    const recs = recommend(h, m, heat);
    expect(recs[0]).toMatchObject({ kind: "wired-ap", room: "mamad", reason: "concrete" });
    expect(recs[0].after).toBeGreaterThan(recs[0].before);
    const mesh = recs.filter((r) => r.kind === "mesh-node");
    expect(mesh.length).toBeGreaterThan(0);
    for (const r of mesh) {
      expect(r.backhaul).toBeGreaterThanOrEqual(-65);
      expect(r.room).not.toBe("mamad");
      expect(r.after).toBeGreaterThanOrEqual(r.before);
    }
  });

  it("does nothing when everything is already good", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const heat = heatMap(SAMPLE_HOUSE, m, { cell: 0.5 });
    const good = { ...heat, cells: heat.cells.map((c) => ({ ...c, rssi: -50 })) };
    expect(recommend(SAMPLE_HOUSE, m, good)).toEqual([]);
  });

  it("stops when no spot has backhaul or fixes enough cells", () => {
    const m = fitModel(SAMPLE_HOUSE);
    const heat = heatMap(SAMPLE_HOUSE, m, { cell: 0.5 });
    const weakBedroom = { ...heat, cells: heat.cells.map((c) => (c.room === "bedroom" ? { ...c, rssi: -90 } : { ...c, rssi: -50 })) };
    expect(recommend(SAMPLE_HOUSE, m, weakBedroom, { backhaulMin: 0 })).toEqual([]);
    expect(recommend(SAMPLE_HOUSE, m, weakBedroom, { minFixedCells: 10000 })).toEqual([]);
    const one = recommend(SAMPLE_HOUSE, m, weakBedroom, { maxMeshNodes: 1, stride: 1, target: -60 });
    expect(one).toHaveLength(1);
    expect(one[0].kind).toBe("mesh-node");
  });
});
