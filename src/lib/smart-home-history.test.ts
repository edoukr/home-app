import { describe, expect, it, vi } from "vitest";
import type { FetchFn, HaHistoryRow, HaState } from "@/lib/ha";
import {
  acMode,
  bandAt,
  buildHistoryView,
  devicesOf,
  HISTORY_FAILURE_TEXT,
  indexAt,
  lightPaint,
  lineCharts,
  linePath,
  loadHistory,
  MAX_SERIES,
  metricsOf,
  type Metric,
  modeLabel,
  parseRange,
  POINTS,
  RANGE_LABELS,
  sample,
  toBands,
  toSteps,
  valueAt,
  xTicks,
  yRange,
} from "./smart-home-history";

const ENV = { HA_URL: "https://ha.example", HA_TOKEN: "tok" };
// 12:00 in Israel (UTC+2).
const NOW = new Date("2026-12-17T10:00:00Z");
const t = (iso: string) => Date.parse(iso);

const state = (entity_id: string, s = "on", attributes: Record<string, unknown> = {}): HaState => ({
  entity_id,
  state: s,
  attributes,
});
const row = (s: string, at: string, attributes?: Record<string, unknown>): HaHistoryRow => ({
  state: s,
  last_changed: at,
  ...(attributes ? { attributes } : {}),
});

describe("range", () => {
  it("is a day unless the week is asked for", () => {
    expect(parseRange("week")).toBe("week");
    expect(parseRange("day")).toBe("day");
    expect(parseRange(undefined)).toBe("day");
    expect(parseRange(["week"])).toBe("day");
    expect(RANGE_LABELS).toEqual({ day: "24 שעות", week: "שבוע" });
  });
});

describe("steps", () => {
  it("sorts rows by when they took effect, attribute changes by last_updated, and drops rows with no time", () => {
    const steps = toSteps(
      [
        row("b", "2026-12-17T09:00:00Z"),
        { state: "c", last_changed: "2026-12-17T08:00:00Z", last_updated: "2026-12-17T09:30:00Z" },
        row("a", "2026-12-17T07:00:00Z"),
        { state: "x" },
        row("y", "not a date"),
      ],
      (r) => r.state,
    );
    expect(steps).toEqual([
      { t: t("2026-12-17T07:00:00Z"), v: "a" },
      { t: t("2026-12-17T09:00:00Z"), v: "b" },
      { t: t("2026-12-17T09:30:00Z"), v: "c" },
    ]);
  });

  it("holds a value until the next change, null before the first", () => {
    const steps = [
      { t: 10, v: 1 },
      { t: 20, v: 2 },
    ];
    expect(valueAt(steps, 5)).toBeNull();
    expect(valueAt(steps, 10)).toBe(1);
    expect(valueAt(steps, 19)).toBe(1);
    expect(valueAt(steps, 25)).toBe(2);
    expect(sample(steps, 0, 30, 4)).toEqual([null, 1, 2, 2]);
  });

  it("turns steps into bands: clipped to the range, neighbours merged, gaps left out", () => {
    const steps = [
      { t: -10, v: "off" },
      { t: 20, v: "on" },
      { t: 40, v: "on" },
      { t: 50, v: null },
      { t: 60, v: "off" },
      { t: 60, v: "on" },
      { t: 150, v: "off" },
    ];
    expect(toBands(steps, 0, 100)).toEqual([
      { from: 0, to: 0.2, value: "off" },
      { from: 0.2, to: 0.5, value: "on" },
      { from: 0.6, to: 1, value: "on" },
    ]);
    expect(bandAt(toBands(steps, 0, 100), 0.3)).toBe("on");
    expect(bandAt(toBands(steps, 0, 100), 0.55)).toBeNull();
  });
});

describe("states to paint", () => {
  it("paints lights like the map", () => {
    expect(lightPaint(row("off", ""))).toBe("off");
    expect(lightPaint(row("unavailable", ""))).toBeNull();
    expect(lightPaint(row("on", ""))).toBe("bright");
    expect(lightPaint(row("on", "", { brightness: 255 }))).toBe("bright");
    expect(lightPaint(row("on", "", { brightness: 100 }))).toBe("dim");
  });

  it("keeps the AC mode, nothing while unavailable", () => {
    expect(acMode(row("cool", ""))).toBe("cool");
    expect(acMode(row("off", ""))).toBe("off");
    expect(acMode(row("unavailable", ""))).toBeNull();
    expect(acMode(row("unknown", ""))).toBeNull();
    expect(modeLabel("off")).toBe("כבוי");
    expect(modeLabel("heat")).toBe("חימום");
    expect(modeLabel("heat_cool")).toBe("heat_cool");
  });
});

describe("metricsOf", () => {
  it("takes each room's readings, the AC's own when a room has no sensor, then outside and the internet", () => {
    const metrics = metricsOf(
      [
        state("sensor.living_room_living_room_ac_indoor_temperature", "21"),
        state("sensor.living_room_living_room_ac_indoor_humidity", "48", { device_class: "humidity", unit_of_measurement: "%" }),
        state("climate.living_room_living_room_ac", "cool"),
        state("climate.bedroom_bedroom_ac", "off", { current_temperature: 19, current_humidity: 55 }),
        state("sensor.living_room_living_room_ac_outdoor_temperature", "13"),
        state("sensor.speedtest_download", "480", { unit_of_measurement: "Mbit/s" }),
        state("sensor.speedtest_ping", "7"),
      ],
      NOW,
    );
    expect(metrics).toEqual<Metric[]>([
      { id: "sensor.living_room_living_room_ac_indoor_temperature", attr: null, name: "סלון", kind: "temperature", unit: "°C" },
      { id: "sensor.living_room_living_room_ac_indoor_humidity", attr: null, name: "סלון", kind: "humidity", unit: "%" },
      { id: "climate.bedroom_bedroom_ac", attr: "current_temperature", name: "חדר שינה", kind: "temperature", unit: "°C" },
      { id: "climate.bedroom_bedroom_ac", attr: "current_humidity", name: "חדר שינה", kind: "humidity", unit: "%" },
      { id: "sensor.living_room_living_room_ac_outdoor_temperature", attr: null, name: "בחוץ", kind: "temperature", unit: "°C" },
      { id: "sensor.speedtest_download", attr: null, name: "הורדה", kind: "download", unit: "Mbit/s" },
      { id: "sensor.speedtest_ping", attr: null, name: "פינג", kind: "ping", unit: "ms" },
    ]);
  });
});

describe("chart geometry", () => {
  it("gives the y range some air and whole numbers", () => {
    expect(yRange([])).toEqual({ min: 0, max: 2 });
    expect(yRange([null])).toEqual({ min: 0, max: 2 });
    expect(yRange([16.2, 23.7, null])).toEqual({ min: 16, max: 24 });
    expect(yRange([20, 20])).toEqual({ min: 19, max: 21 });
  });

  it("draws a line that lifts the pen over gaps", () => {
    expect(linePath([0, 10, null, 5, 5], 0, 10, 100, 40)).toBe("M0 40 L25 0 M75 20 L100 20");
    expect(linePath([3], 0, 10, 100, 40)).toBe("M0 28");
    expect(linePath([null, null], 0, 10, 100, 40)).toBe("");
  });

  it("finds the point under a finger", () => {
    expect(indexAt(0, 145)).toBe(0);
    expect(indexAt(0.5, 145)).toBe(72);
    expect(indexAt(1.2, 145)).toBe(144);
    expect(indexAt(-1, 145)).toBe(0);
  });

  it("marks every 6 hours for a day and every midnight for a week, in Israel time", () => {
    const end = NOW.getTime();
    const day = xTicks("day", end - 24 * 3_600_000, end);
    expect(day.map((x) => x.label)).toEqual(["18:00", "00:00", "06:00"]);
    expect(day[0].at).toBeCloseTo(6 / 24);
    const week = xTicks("week", end - 7 * 24 * 3_600_000, end);
    expect(week.map((x) => x.label)).toEqual(["ו׳", "שבת", "א׳", "ב׳", "ג׳", "ד׳", "ה׳"]);
  });
});

// ---------- The view ----------

const STATES: HaState[] = [
  state("sensor.living_room_living_room_ac_indoor_temperature", "21", { device_class: "temperature", unit_of_measurement: "°C" }),
  state("sensor.bedroom_bedroom_ac_indoor_temperature", "19"),
  state("sensor.living_room_living_room_ac_outdoor_temperature", "13"),
  state("sensor.not_listed_temperature", "40"),
  state("light.wiz_tunable_white_5b4ca4", "off", { friendly_name: "Inner" }),
  state("light.wiz_tunable_white_5cf14a", "on", { brightness: 255 }),
  state("light.balcony", "on", { friendly_name: "Balcony" }),
  state("climate.bedroom_bedroom_ac", "off"),
  state("climate.living_room_living_room_ac", "cool"),
  state("climate.garage_ac", "heat", { friendly_name: "Garage AC" }),
  state("script.fade_lights", "off"),
  state("automation.lights_3_night_21_00", "on"),
];

const HISTORY: Record<string, HaHistoryRow[]> = {
  "sensor.living_room_living_room_ac_indoor_temperature": [
    row("20", "2026-12-16T10:00:00Z"),
    row("unavailable", "2026-12-16T22:00:00Z"),
    row("22", "2026-12-17T04:00:00Z"),
  ],
  "sensor.bedroom_bedroom_ac_indoor_temperature": [row("18.5", "2026-12-16T10:00:00Z")],
  "light.wiz_tunable_white_5cf14a": [
    row("off", "2026-12-16T10:00:00Z", {}),
    row("on", "2026-12-16T16:00:00Z", { brightness: 255 }),
    { state: "on", last_changed: "2026-12-16T16:00:00Z", last_updated: "2026-12-16T19:00:00Z", attributes: { brightness: 80 } },
    row("off", "2026-12-16T22:00:00Z", {}),
  ],
  "climate.living_room_living_room_ac": [row("off", "2026-12-16T10:00:00Z"), row("cool", "2026-12-17T06:00:00Z")],
  "climate.bedroom_bedroom_ac": [row("heat", "2026-12-16T10:00:00Z"), row("unavailable", "2026-12-16T16:00:00Z")],
  "climate.garage_ac": [row("heat_cool", "2026-12-16T10:00:00Z")],
};

describe("devicesOf", () => {
  it("draws every light and AC, never hidden ones", () => {
    const { lights, acs } = devicesOf(STATES);
    expect(lights).toHaveLength(3);
    expect(acs).toHaveLength(3);
    expect(devicesOf([state("light.a"), state("script.fade_lights")]).lights).toHaveLength(1);
  });
});

describe("buildHistoryView", () => {
  const view = buildHistoryView(STATES, HISTORY, "day", NOW);

  it("puts the temperatures on one chart, in table order, with gaps where Home Assistant had nothing", () => {
    expect(view.range).toBe("day");
    expect(view.times).toHaveLength(POINTS.day);
    expect(view.times[0]).toBe("אתמול 12:00");
    expect(view.times.at(-1)).toBe("היום 12:00");
    expect(view.charts).toHaveLength(1);
    const [chart] = view.charts;
    expect(chart.title).toBe("טמפרטורה");
    expect(chart.series.map((s) => [s.name, s.slot])).toEqual([
      ["סלון", 1],
      ["חדר שינה", 2],
      ["בחוץ", 3],
    ]);
    const living = chart.series[0];
    expect(living.values[0]).toBe(20);
    expect(living.values[72]).toBeNull();
    expect(living.texts[72]).toBeNull();
    expect(living.last).toBe("22°");
    expect([living.low, living.high]).toEqual(["20°", "22°"]);
    const outside = chart.series[2];
    expect([outside.last, outside.low, outside.high]).toEqual([null, null, null]);
    expect([chart.min, chart.max]).toEqual([18, 22]);
    expect(chart.yTicks).toEqual([
      { at: 0, label: "18°" },
      { at: 0.5, label: "20°" },
      { at: 1, label: "22°" },
    ]);
  });

  it("groups lights by room, painted like the map", () => {
    expect(view.lights.map((g) => g.room)).toEqual(["סלון", "עוד"]);
    expect(view.lights[0].rows.map((r) => r.name)).toEqual(["ליד החלון", "פנימית"]);
    expect(view.lights[0].rows[0].bands.map((b) => b.value)).toEqual(["off", "bright", "dim", "off"]);
    expect(view.lights[0].rows[1].bands).toEqual([]);
    expect(view.lights[1].rows[0].name).toBe("Balcony");
  });

  it("names ACs by their room, and keys only the modes that show", () => {
    expect(view.acs.map((a) => a.name)).toEqual(["סלון", "חדר שינה", "Garage AC"]);
    expect(view.acs[0].bands.map((b) => b.value)).toEqual(["off", "cool"]);
    expect(view.acs[1].bands).toEqual([{ from: 0, to: 0.25, value: "heat" }]);
    expect(view.acModes).toEqual(["off", "cool", "heat", "heat_cool"]);
  });

  it("splits a kind with more lines than colors into a second chart", () => {
    const many: Metric[] = Array.from({ length: MAX_SERIES + 1 }, (_, i) => ({
      id: `sensor.h${i}`,
      attr: null,
      name: `${i}`,
      kind: "humidity",
      unit: "%",
    }));
    const charts = lineCharts(many, {}, 0, 100, 3);
    expect(charts.map((c) => [c.key, c.title, c.series.length])).toEqual([
      ["humidity", "לחות", MAX_SERIES],
      ["humidity-2", "לחות", 1],
    ]);
    expect(charts[1].series[0].slot).toBe(1);
    expect(charts[1].series[0].values).toEqual([null, null, null]);
  });

  it("reads an AC's own temperature from its attributes, and draws download and upload together", () => {
    const charts = lineCharts(
      [
        { id: "climate.x", attr: "current_temperature", name: "חדר", kind: "temperature", unit: "°C" },
        { id: "sensor.speedtest_download", attr: null, name: "הורדה", kind: "download", unit: "Mbit/s" },
        { id: "sensor.speedtest_upload", attr: null, name: "העלאה", kind: "upload", unit: "Mbit/s" },
      ],
      {
        "climate.x": [row("cool", "1970-01-01T00:00:00Z", { current_temperature: 23.5 })],
        "sensor.speedtest_download": [row("480.4", "1970-01-01T00:00:00Z")],
      },
      0,
      100,
      2,
    );
    expect(charts.map((c) => c.title)).toEqual(["טמפרטורה", "מהירות אינטרנט"]);
    expect(charts[0].series[0]).toMatchObject({ id: "climate.x:current_temperature", last: "23.5°" });
    expect(charts[1].series.map((x) => [x.name, x.last])).toEqual([
      ["הורדה", "480 Mbps"],
      ["העלאה", null],
    ]);
    expect(charts[1].yTicks.at(-1)!.label).toBe("482 Mbps");
  });

  it("orders unlisted lights and unknown modes after the rest", () => {
    const built = buildHistoryView(
      [state("light.b_lamp", "off", { friendly_name: "ב" }), state("light.a_lamp", "off", { friendly_name: "א" }), state("climate.x", "off"), state("climate.y", "off"), state("climate.z", "off")],
      {
        "climate.x": [row("zzz", "2026-12-17T09:00:00Z"), row("aaa", "2026-12-17T09:30:00Z")],
        "climate.y": [row("dry", "2026-12-17T09:00:00Z")],
      },
      "day",
      NOW,
    );
    expect(built.lights[0].rows.map((r) => r.name)).toEqual(["א", "ב"]);
    expect(built.acModes).toEqual(["dry", "aaa", "zzz"]);
    expect(built.acs.at(-1)!.bands).toEqual([]);
  });
});

// ---------- Loading ----------

function fakeHa(handlers: { states?: Response; plain?: Response; rich?: Response }): FetchFn {
  return vi.fn(async (url: string) => {
    if (url.endsWith("/api/states")) return handlers.states ?? new Response(JSON.stringify(STATES));
    const u = new URL(url);
    const rich = !u.searchParams.has("minimal_response");
    const body = Object.entries(HISTORY)
      .filter(([id]) => (u.searchParams.get("filter_entity_id") ?? "").split(",").includes(id))
      .map(([id, rows]) => rows.map((r, i) => (i === 0 ? { entity_id: id, ...r } : r)));
    return (rich ? handlers.rich : handlers.plain) ?? new Response(JSON.stringify(body));
  });
}

describe("loadHistory", () => {
  it("reads the house, then the recorder for the range", async () => {
    const fetchFn = fakeHa({});
    const res = await loadHistory({ env: ENV, fetchFn, now: NOW, range: "week" });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.view.range).toBe("week");
    expect(res.view.charts[0].series[0].values[0]).toBeNull();
    expect(res.view.lights[0].rows[0].bands.length).toBeGreaterThan(0);
    const urls = vi.mocked(fetchFn).mock.calls.map(([u]) => decodeURIComponent(u));
    expect(urls.filter((u) => u.includes("/api/history/period/2026-12-10T10:00:00.000Z"))).toHaveLength(2);
  });

  it("is off without a token, and passes a failed read of the house on", async () => {
    expect(await loadHistory({ env: {}, fetchFn: fakeHa({}) })).toEqual({ ok: false, reason: "off" });
    expect(await loadHistory({ env: ENV, fetchFn: fakeHa({ states: new Response("", { status: 502 }) }) })).toEqual({
      ok: false,
      reason: "down",
    });
  });

  it("says the recorder failed when the house answers but its history does not", async () => {
    const missing = () => new Response("", { status: 404 });
    expect(await loadHistory({ env: ENV, fetchFn: fakeHa({ plain: missing() }) })).toEqual({ ok: false, reason: "history" });
    expect(await loadHistory({ env: ENV, fetchFn: fakeHa({ rich: missing() }) })).toEqual({ ok: false, reason: "history" });
    expect(await loadHistory({ env: ENV, fetchFn: fakeHa({ rich: new Response("", { status: 401 }) }) })).toEqual({
      ok: false,
      reason: "auth",
    });
    expect(HISTORY_FAILURE_TEXT.title).toContain("Home Assistant");
  });

  it("uses the process env, global fetch and the clock by default", async () => {
    vi.stubEnv("HA_URL", "");
    expect(await loadHistory()).toEqual({ ok: false, reason: "off" });
    vi.unstubAllEnvs();
  });
});
