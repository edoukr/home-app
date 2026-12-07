import { describe, expect, it } from "vitest";
import { LEVEL_COLOR, LEVEL_LABEL, toGeoJSON, toSvg } from "./export.ts";
import type { House } from "./model.ts";
import { recommend, roomSignals } from "./recommend.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";
import { fitModel, heatMap } from "./signal.ts";

const m = fitModel(SAMPLE_HOUSE);
const heat = heatMap(SAMPLE_HOUSE, m, { cell: 0.5 });
const rooms = roomSignals(SAMPLE_HOUSE, heat);

describe("toGeoJSON", () => {
  it("exports rooms, walls, devices and samples in local meters", () => {
    const g = toGeoJSON(SAMPLE_HOUSE, { rooms });
    expect(g.type).toBe("FeatureCollection");
    const f = g.features as { id: string; geometry: { type: string; coordinates: unknown }; properties: Record<string, unknown> }[];
    const living = f.find((x) => x.id === "living")!;
    expect(living.geometry.type).toBe("Polygon");
    expect((living.geometry.coordinates as number[][][])[0]).toHaveLength(5);
    expect(living.properties).toMatchObject({ layer: "room", area: 30, kind: "room" });
    expect(living.properties.rssiMedian).toBeTypeOf("number");
    const wall = f.find((x) => x.id === "living-office")!;
    expect(wall.properties.openings).toEqual([{ id: "door-office", kind: "door", at: 2, width: 0.9 }]);
    const bulb = f.find((x) => x.id === "light-living")!;
    expect(bulb.properties).toMatchObject({ layer: "device", entityId: "light.sample_living", height: 2.6 });
    expect(bulb.properties.ip).toBeUndefined();
    expect(f.find((x) => x.id === "light-office")!.properties.signalSensor).toBe("sensor.sample_office_signal_strength");
    expect(f.filter((x) => x.properties.layer === "sample")).toHaveLength(5);
    expect(f.find((x) => x.id === "sample-5")!.properties.deviceId).toBeUndefined();
  });

  it("includes network fields only when asked, and works without signal", () => {
    const g = toGeoJSON(SAMPLE_HOUSE, { withNetwork: true });
    const f = g.features as { id: string; properties: Record<string, unknown> }[];
    expect(f.find((x) => x.id === "light-living")!.properties).toMatchObject({ ip: "10.0.0.11", mac: "aa:bb:cc:00:00:01" });
    expect(f.find((x) => x.id === "living")!.properties.rssiMedian).toBeUndefined();
  });
});

describe("toSvg", () => {
  it("draws heat, walls with gaps, labels, devices, suggestions and a legend", () => {
    const recs = recommend(SAMPLE_HOUSE, m, heat);
    const svg = toSvg(SAMPLE_HOUSE, heat, { rooms, recommendations: recs, title: "בית & <test>" });
    expect(svg.startsWith("<svg")).toBe(true);
    expect(svg).toContain("<title>בית &amp; &lt;test&gt;</title>");
    expect(svg.match(/dBm⁩<\/title><\/rect>/g)!.length).toBe(heat.cells.length);
    expect(svg).toContain('data-room="mamad"');
    expect(svg).toContain(`>${LEVEL_LABEL.excellent}<`);
    expect(svg).toContain(LEVEL_COLOR.dead);
    expect(svg).toContain('stroke-dasharray="4 3"'); // windows
    expect(svg).toContain('data-device="ac-bedroom"');
    expect(svg).toContain("מיקום מומלץ");
    expect(svg).toContain("נקודת גישה קווית");
    for (const k of ["נורה", "מזגן", "ראוטר", "מגדיל טווח", "מתג"]) expect(svg).toContain(k);
  });

  it("draws a plain plan without heat or suggestions, all marker kinds", () => {
    const h: House = structuredClone(SAMPLE_HOUSE);
    h.devices.push({ id: "ap", name: "AP", kind: "access-point", room: "office", position: [7, 1] });
    h.devices.push({ id: "s1", name: "S", kind: "sensor", room: "office", position: [7, 3] });
    // An opening at the very start and end of a wall leaves no solid piece there.
    h.openings.push({ id: "edge", wall: "e", kind: "door", at: 0.5, width: 1 });
    h.openings.push({ id: "edge2", wall: "e", kind: "window", at: 7.5, width: 1 });
    const recs = [{ kind: "mesh-node" as const, room: "living", position: [2, 2] as [number, number], reason: "coverage" as const, backhaul: -60, fixedCells: 10, before: -75, after: -65 }];
    const svg = toSvg(h, null, { scale: 40, recommendations: recs });
    expect(svg).not.toContain('data-layer="heat"');
    expect(svg).not.toContain(LEVEL_LABEL.good);
    expect(svg).toContain("יחידת Mesh");
    expect(svg).toContain("נקודת גישה");
    expect(svg).toContain("חיישן");
    const plain = toSvg(SAMPLE_HOUSE, null);
    expect(plain.split("\n")[1]).not.toContain("<title>");
    expect(plain).not.toContain('data-layer="suggested"');
  });
});
