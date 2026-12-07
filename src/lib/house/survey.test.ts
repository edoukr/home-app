import { describe, expect, it } from "vitest";
import { parsePilot, stats, summarizePilots, windowStats } from "./survey.ts";

describe("survey", () => {
  it("parses WiZ getPilot replies", () => {
    expect(parsePilot('{"method":"getPilot","result":{"mac":"AABBCC5B2620","rssi":-73,"state":true}}')).toEqual({
      id: "5b2620",
      mac: "aabbcc5b2620",
      rssi: -73,
    });
    expect(parsePilot("not json")).toBeNull();
    expect(parsePilot("null")).toBeNull();
    expect(parsePilot('{"result":{"mac":"abc","rssi":-50}}')).toBeNull();
    expect(parsePilot('{"result":{"mac":"aabbccddeeff"}}')).toBeNull();
    expect(parsePilot('{"error":{"code":-32601}}')).toBeNull();
  });

  it("computes stats", () => {
    expect(stats([])).toBeNull();
    expect(stats([-60, -50, -55])).toEqual({ n: 3, mean: -55, median: -55, min: -60, max: -50 });
    expect(stats([-60, -50])?.median).toBe(-55);
  });

  it("summarizes rounds per bulb", () => {
    const m = summarizePilots([
      { id: "a", mac: "x", rssi: -50 },
      { id: "a", mac: "x", rssi: -52 },
      { id: "b", mac: "y", rssi: -80 },
    ]);
    expect(m.get("a")?.mean).toBe(-51);
    expect(m.get("b")?.n).toBe(1);
  });

  it("cuts Home Assistant history into survey windows", () => {
    const history = [
      { state: "-70", last_changed: "2026-12-07T10:00:00Z" },
      { state: "-72", last_changed: "2026-12-07T10:01:30Z" },
      { state: "unavailable", last_changed: "2026-12-07T10:01:40Z" },
      { state: "-74", last_changed: "2026-12-07T10:01:50Z" },
      { state: "", last_changed: "2026-12-07T10:05:00Z" },
    ];
    const out = windowStats(history, [
      { label: "hall", start: "2026-12-07T10:01:00Z", end: "2026-12-07T10:02:00Z" },
      { label: "before", start: "2026-12-07T09:00:00Z", end: "2026-12-07T09:30:00Z" },
      { label: "after-blank", start: "2026-12-07T10:06:00Z", end: "2026-12-07T10:07:00Z" },
    ]);
    expect(out[0]).toEqual({ label: "hall", stats: { n: 3, mean: -72, median: -72, min: -74, max: -70 } });
    expect(out[1].stats).toBeNull();
    expect(out[2].stats).toBeNull();
  });
});
