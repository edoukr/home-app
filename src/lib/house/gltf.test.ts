import { describe, expect, it } from "vitest";
import { hexToLinear, toGlb, wallPieces } from "./gltf.ts";
import type { House } from "./model.ts";
import { recommend } from "./recommend.ts";
import { SAMPLE_HOUSE } from "./sample-house.ts";
import { fitModel, heatMap } from "./signal.ts";

interface Gltf {
  asset: { version: string };
  scenes: { nodes: number[] }[];
  nodes: { name: string; mesh?: number; children?: number[]; translation?: number[]; extras?: Record<string, unknown> }[];
  meshes: { primitives: { attributes: Record<string, number>; indices: number }[] }[];
  materials: { name: string; extensions?: object }[];
  accessors: { bufferView: number; count: number; type: string; componentType: number; min?: number[]; max?: number[] }[];
  bufferViews: { byteOffset: number; byteLength: number }[];
  buffers: { byteLength: number }[];
}

function readGlb(bytes: Uint8Array): { json: Gltf; bin: Uint8Array } {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  expect(dv.getUint32(0, true)).toBe(0x46546c67);
  expect(dv.getUint32(4, true)).toBe(2);
  expect(dv.getUint32(8, true)).toBe(bytes.byteLength);
  const jsonLen = dv.getUint32(12, true);
  expect(jsonLen % 4).toBe(0);
  expect(dv.getUint32(16, true)).toBe(0x4e4f534a);
  const json = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLen))) as Gltf;
  const binLen = dv.getUint32(20 + jsonLen, true);
  expect(dv.getUint32(24 + jsonLen, true)).toBe(0x004e4942);
  return { json, bin: bytes.subarray(28 + jsonLen, 28 + jsonLen + binLen) };
}

const m = fitModel(SAMPLE_HOUSE);
const heat = heatMap(SAMPLE_HOUSE, m, { cell: 0.5 });

describe("toGlb", () => {
  it("writes a valid GLB with walls, rooms, heat map, devices and suggestions", () => {
    const recs = recommend(SAMPLE_HOUSE, m, heat);
    const { json, bin } = readGlb(toGlb(SAMPLE_HOUSE, heat, recs));
    expect(json.asset.version).toBe("2.0");
    expect(json.buffers[0].byteLength).toBe(bin.byteLength);
    for (const v of json.bufferViews) {
      expect(v.byteOffset % 4).toBe(0);
      expect(v.byteOffset + v.byteLength).toBeLessThanOrEqual(bin.byteLength);
    }
    for (const mesh of json.meshes) {
      const pos = json.accessors[mesh.primitives[0].attributes.POSITION];
      expect(pos.min).toHaveLength(3);
      expect(pos.max).toHaveLength(3);
      expect(json.accessors[mesh.primitives[0].indices].count % 3).toBe(0);
    }
    const byName = (n: string) => json.nodes.find((x) => x.name === n)!;
    expect(byName("walls").children!.length).toBe(SAMPLE_HOUSE.walls.length);
    expect(byName("room-mamad").extras).toMatchObject({ roomId: "mamad", kind: "safe-room" });
    const bulb = byName("light-living");
    expect(bulb.extras).toMatchObject({ entityId: "light.sample_living", room: "living" });
    expect(bulb.translation).toEqual([3, 2.6, -2.5]);
    expect(byName("boiler").extras!.entityId).toBeUndefined();
    const heatMesh = json.meshes[byName("wifi-heatmap").mesh!];
    expect(heatMesh.primitives[0].attributes.COLOR_0).toBeTypeOf("number");
    expect(json.materials.find((x) => x.name === "wifi-heatmap")!.extensions).toEqual({ KHR_materials_unlit: {} });
    expect(byName("suggested-1").extras!.kind).toBe("wired-ap");
    // Max height of walls is the ceiling.
    const wall = json.accessors[json.meshes[byName("wall-s").mesh!].primitives[0].attributes.POSITION];
    expect(wall.max![1]).toBeCloseTo(2.7);
  });

  it("works without heat map or suggestions, and skips empty walls", () => {
    const h: House = structuredClone(SAMPLE_HOUSE);
    h.walls.push({ id: "tiny", a: [0, 0], b: [0.5, 0], material: "drywall" });
    h.openings.push({ id: "full", wall: "tiny", kind: "door", at: 0.25, width: 0.5 });
    h.openings.push({ id: "w2", wall: "s", kind: "window", at: 7, width: 1 }); // two openings on one wall
    h.ceiling = 2.1; // no lintel above a door
    h.devices.push({ id: "x", name: "X", kind: "other", room: "office", position: [7, 1] });
    const { json } = readGlb(toGlb(h, null));
    expect(json.nodes.find((x) => x.name === "wifi-heatmap")).toBeUndefined();
    expect(json.nodes.find((x) => x.name === "wall-tiny")).toBeUndefined();
    expect(json.nodes.find((x) => x.name === "suggested-access-points")).toBeUndefined();
    const { json: j2 } = readGlb(toGlb(h, { ...heat, cells: [] }));
    expect(j2.nodes.find((x) => x.name === "wifi-heatmap")).toBeUndefined();
  });
});

describe("wallPieces", () => {
  it("splits a wall around a door and a window", () => {
    const pieces = wallPieces(SAMPLE_HOUSE, "s"); // 10 m wall, window at 2..4
    expect(pieces).toEqual([
      { t0: 0, t1: 2, z0: 0, z1: 2.7 },
      { t0: 2, t1: 4, z0: 2.1, z1: 2.7 },
      { t0: 2, t1: 4, z0: 0, z1: 0.9 },
      { t0: 4, t1: 10, z0: 0, z1: 2.7 },
    ]);
  });
});

describe("hexToLinear", () => {
  it("converts sRGB to linear", () => {
    expect(hexToLinear("#000000")).toEqual([0, 0, 0]);
    expect(hexToLinear("#ffffff")).toEqual([1, 1, 1]);
    expect(hexToLinear("#010101")[0]).toBeCloseTo(1 / 255 / 12.92, 6);
  });
});
