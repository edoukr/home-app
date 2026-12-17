import { describe, expect, it } from "vitest";
import type { HaState } from "./ha";
import {
  checkedText,
  climateText,
  indoorCelsius,
  internetLineMeasures,
  internetView,
  measureOf,
  measureText,
  quality,
  roomKindOf,
  roomMeasures,
  sheetMeasures,
  toShownUnit,
  unitOf,
} from "./smart-home-readings";

const sensor = (entity_id: string, state: string, attributes: Record<string, unknown> = {}, extra: Partial<HaState> = {}): HaState => ({
  entity_id,
  state,
  attributes,
  ...extra,
});

describe("room readings", () => {
  it("knows what a sensor measures, by device class first, then by its name", () => {
    expect(roomKindOf(sensor("sensor.a", "1", { device_class: "temperature" }))).toBe("temperature");
    expect(roomKindOf(sensor("sensor.a", "1", { device_class: "humidity" }))).toBe("humidity");
    expect(roomKindOf(sensor("sensor.a", "1", { device_class: "power" }))).toBe("power");
    // A class that is not a room reading wins over the name.
    expect(roomKindOf(sensor("sensor.a_temperature", "1", { device_class: "energy" }))).toBeNull();
    expect(roomKindOf(sensor("sensor.ac_indoor_temperature", "1"))).toBe("temperature");
    expect(roomKindOf(sensor("sensor.ac_indoor_humidity", "1"))).toBe("humidity");
    expect(roomKindOf(sensor("sensor.ac_realtime_power", "1"))).toBe("power");
    expect(roomKindOf(sensor("sensor.ac_total_energy", "1"))).toBeNull();
    // Outside readings and other domains are not a room's.
    expect(roomKindOf(sensor("sensor.ac_outdoor_temperature", "1", { device_class: "temperature" }))).toBeNull();
    expect(roomKindOf(sensor("sensor.outside_humidity", "1"))).toBeNull();
    expect(roomKindOf(sensor("climate.ac_temperature", "1"))).toBeNull();
  });

  it("reads a number with its unit, or nothing", () => {
    expect(measureOf(sensor("sensor.t", "21.5", { unit_of_measurement: "°C" }), "temperature")).toEqual({
      id: "sensor.t",
      kind: "temperature",
      value: 21.5,
      unit: "°C",
    });
    expect(measureOf(sensor("sensor.p", "0.4", { unit_of_measurement: "kW" }), "power")?.unit).toBe("kW");
    expect(measureOf(sensor("sensor.p", "40"), "power")?.unit).toBe("W");
    expect(measureOf(sensor("sensor.h", "48", { unit_of_measurement: "" }), "humidity")?.unit).toBe("%");
    expect(measureOf(sensor("sensor.h", "unavailable"), "humidity")).toBeNull();
    expect(measureOf(sensor("sensor.h", " "), "humidity")).toBeNull();
  });

  it("shows °C, Mbit/s and ms whatever unit Home Assistant gives", () => {
    expect(toShownUnit("temperature", 59, "°F")).toBe(15);
    expect(toShownUnit("temperature", 68, "F")).toBe(20);
    expect(toShownUnit("temperature", 294.15, "K")).toBe(21);
    expect(toShownUnit("temperature", 21.5, "°C")).toBe(21.5);
    expect(toShownUnit("download", 482_310_000, "bit/s")).toBe(482.3);
    expect(toShownUnit("download", 482_310, "kbit/s")).toBe(482.3);
    expect(toShownUnit("upload", 1.2, "Gbit/s")).toBe(1200);
    expect(toShownUnit("download", 60, "MB/s")).toBe(480);
    expect(toShownUnit("download", 482.3, "Mbit/s")).toBe(482.3);
    expect(toShownUnit("download", 482.3, null)).toBe(482.3);
    expect(toShownUnit("download", 482.3, "furlongs")).toBe(482.3);
    expect(toShownUnit("ping", 0.007, "s")).toBe(7);
    expect(toShownUnit("ping", 7, "ms")).toBe(7);
    expect(toShownUnit("humidity", 48, "%")).toBe(48);
    expect(unitOf({ attributes: { unit_of_measurement: "°F" } })).toBe("°F");
    expect(unitOf({ attributes: { unit_of_measurement: 3 } })).toBeNull();
    expect(measureOf(sensor("sensor.t", "59", { unit_of_measurement: "°F" }), "temperature")).toEqual({
      id: "sensor.t",
      kind: "temperature",
      value: 15,
      unit: "°C",
    });
    expect(measureOf(sensor("sensor.speedtest_download", "482310000", { unit_of_measurement: "bit/s" }), "download")).toEqual({
      id: "sensor.speedtest_download",
      kind: "download",
      value: 482.3,
      unit: "Mbit/s",
    });
  });

  it("takes a room temperature that only makes sense in °F as °F, and keeps anything else", () => {
    expect(indoorCelsius(21.5)).toBe(21.5);
    expect(indoorCelsius(45)).toBe(45);
    expect(indoorCelsius(59)).toBe(15);
    expect(indoorCelsius(77)).toBe(25);
    // Not a room temperature in either unit: shown as it came, never hidden.
    expect(indoorCelsius(150)).toBe(150);
    const room = roomMeasures([sensor("sensor.ac_indoor_temperature", "59", { unit_of_measurement: "°C" })], []);
    expect(room[0].value).toBe(15);
    expect(roomMeasures([], [sensor("climate.a", "heat", { current_temperature: 59 })])[0].value).toBe(15);
  });

  it("takes the first sensor of each kind, in kind order", () => {
    const measures = roomMeasures(
      [
        sensor("sensor.ac_realtime_power", "450", { unit_of_measurement: "W" }),
        sensor("sensor.ac_indoor_humidity", "unknown"),
        sensor("sensor.extra_humidity", "51", { device_class: "humidity" }),
        sensor("sensor.ac_indoor_temperature", "21.5"),
        sensor("sensor.other_temperature", "30"),
      ],
      [],
    );
    expect(measures.map((m) => [m.id, m.kind, m.value])).toEqual([
      ["sensor.ac_indoor_temperature", "temperature", 21.5],
      ["sensor.extra_humidity", "humidity", 51],
      ["sensor.ac_realtime_power", "power", 450],
    ]);
  });

  it("falls back to the AC's own temperature and humidity, never its power", () => {
    const acs = [
      sensor("climate.a", "off", { current_temperature: "n/a" }),
      sensor("climate.b", "cool", { current_temperature: 19, current_humidity: "55" }),
    ];
    expect(roomMeasures([], acs)).toEqual([
      { id: "climate.b", kind: "temperature", value: 19, unit: "°C" },
      { id: "climate.b", kind: "humidity", value: 55, unit: "%" },
    ]);
    expect(roomMeasures([sensor("sensor.x_temperature", "20")], acs).map((m) => m.id)).toEqual(["sensor.x_temperature", "climate.b"]);
    expect(roomMeasures([], [])).toEqual([]);
  });

  it("writes each kind in its own way", () => {
    expect(measureText({ kind: "temperature", value: 21.54, unit: "°C" })).toBe("21.5°");
    expect(measureText({ kind: "humidity", value: 48.6, unit: "%" })).toBe("49%");
    expect(measureText({ kind: "power", value: 1234.5, unit: "W" })).toBe("1,234.5 W");
    expect(measureText({ kind: "download", value: 482.31, unit: "Mbit/s" })).toBe("482 Mbps");
    expect(measureText({ kind: "upload", value: 95.2, unit: "Mbit/s" })).toBe("95 Mbps");
    expect(measureText({ kind: "ping", value: 7.4, unit: "ms" })).toBe("7 ms");
  });

  it("shows AC power in the sheet only while it draws some", () => {
    const t = { kind: "temperature", value: 0 } as const;
    const off = { kind: "power", value: 0 } as const;
    const on = { kind: "power", value: 450 } as const;
    expect(sheetMeasures([t, off])).toEqual([t]);
    expect(sheetMeasures([t, on])).toEqual([t, on]);
  });

  it("gives a room's climate as one short line", () => {
    expect(
      climateText([
        { kind: "temperature", value: 21.5, unit: "°C" },
        { kind: "humidity", value: 48, unit: "%" },
        { kind: "power", value: 450, unit: "W" },
      ]),
    ).toBe("21.5° · 48%");
    expect(climateText([{ kind: "power", value: 450, unit: "W" }])).toBe("");
    expect(climateText([])).toBe("");
  });
});

describe("internet", () => {
  it("rates the connection by download speed and ping", () => {
    expect(quality(null, 5)).toBeNull();
    expect(quality(500, 7)).toBe("great");
    expect(quality(500, null)).toBe("great");
    expect(quality(500, 50)).toBe("good");
    expect(quality(30, null)).toBe("good");
    expect(quality(30, 120)).toBe("slow");
    expect(quality(10, 5)).toBe("slow");
  });

  it("reads Speedtest.net sensors, with the newest test time", () => {
    const view = internetView([
      sensor("sensor.speedtest_ping", "7", { unit_of_measurement: "ms" }, { last_reported: "2026-12-01T15:00:00Z" }),
      sensor("sensor.speedtest_upload", "95.2", {}, { last_updated: "2026-12-01T17:00:00Z", last_changed: "2026-12-01T10:00:00Z" }),
      sensor("sensor.speedtest_download", "482.31", { unit_of_measurement: "Mbit/s" }, { last_changed: "bad", last_reported: "2026-12-01T16:00:00Z" }),
      sensor("sensor.living_temperature", "20"),
    ]);
    expect(view).toEqual({
      measures: [
        { id: "sensor.speedtest_download", kind: "download", value: 482.31, unit: "Mbit/s" },
        { id: "sensor.speedtest_upload", kind: "upload", value: 95.2, unit: "Mbit/s" },
        { id: "sensor.speedtest_ping", kind: "ping", value: 7, unit: "ms" },
      ],
      quality: "great",
      at: "2026-12-01T17:00:00Z",
    });
  });

  it("reads Fast.com and named Speedtest sensors, skipping ones with no number", () => {
    const view = internetView([
      sensor("sensor.fast_com_download", "120"),
      sensor("sensor.speedtest_net_ping", "unavailable"),
    ]);
    expect(view).toEqual({ measures: [{ id: "sensor.fast_com_download", kind: "download", value: 120, unit: "Mbit/s" }], quality: "great", at: null });
    expect(internetView([sensor("sensor.speedtest_net_ping", "40", {}, { last_changed: "nope" })])).toEqual({
      measures: [{ id: "sensor.speedtest_net_ping", kind: "ping", value: 40, unit: "ms" }],
      quality: null,
      at: null,
    });
  });

  it("is nothing without a speed test", () => {
    expect(internetView([sensor("sensor.speedtest_download", "unknown"), sensor("sensor.router_download", "5")])).toBeNull();
    expect(internetView([])).toBeNull();
  });

  it("puts the speeds on the small line, or the ping when there is no speed", () => {
    const d = { id: "d", kind: "download", value: 482, unit: "Mbit/s" } as const;
    const u = { id: "u", kind: "upload", value: 95, unit: "Mbit/s" } as const;
    const p = { id: "p", kind: "ping", value: 7, unit: "ms" } as const;
    expect(internetLineMeasures({ measures: [d, u, p] })).toEqual([d, u]);
    expect(internetLineMeasures({ measures: [p] })).toEqual([p]);
  });

  it("says when the test ran, in Jerusalem time", () => {
    const now = new Date("2026-12-01T19:00:00Z");
    expect(checkedText("2026-12-01T12:00:00Z", now)).toBe("היום 14:00");
    expect(checkedText("2026-11-30T19:00:00Z", now)).toBe("אתמול 21:00");
  });
});
