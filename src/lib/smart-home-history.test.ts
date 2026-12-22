import { describe, expect, it, vi } from "vitest";
import type { FetchFn, HaHistoryRow, HaState } from "@/lib/ha";
import {
  acMode,
  bandAt,
  buildHistoryView,
  devicesOf,
  fromWhen,
  HISTORY_FAILURE_TEXT,
  israelMidnight,
  indexAt,
  lightPaint,
  lineCharts,
  linePath,
  loadHistory,
  MAX_SERIES,
  metricsOf,
  type Metric,
  MAX_DAYS,
  modeLabel,
  parseSpan,
  POINTS,
  PRESET_LABELS,
  sample,
  shownValue,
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

const HOUR = 3_600_000;

describe("range", () => {
  it("is a preset that ends now, 24 hours unless another is asked for", () => {
    const end = NOW.getTime();
    expect(parseSpan({ range: "week" }, NOW)).toEqual({ preset: "week", from: null, to: null, start: end - 7 * 24 * HOUR, end });
    expect(parseSpan({ range: "6h" }, NOW).start).toBe(end - 6 * HOUR);
    expect(parseSpan({ range: "month" }, NOW).start).toBe(end - 30 * 24 * HOUR);
    expect(parseSpan({}, NOW).preset).toBe("day");
    expect(parseSpan({ range: ["week"] }, NOW).preset).toBe("day");
    expect(Object.values(PRESET_LABELS)).toEqual(["6 שעות", "24 שעות", "3 ימים", "שבוע", "חודש"]);
  });

  it("finds midnight in Israel, winter and summer", () => {
    expect(new Date(israelMidnight("2026-12-17")).toISOString()).toBe("2026-12-16T22:00:00.000Z");
    expect(new Date(israelMidnight("2026-07-01")).toISOString()).toBe("2026-06-30T21:00:00.000Z");
  });

  it("takes any days, whole Israel days, up to now and at most a month", () => {
    expect(parseSpan({ start: "2026-12-10", end: "2026-12-12" }, NOW)).toEqual({
      preset: null,
      from: "2026-12-10",
      to: "2026-12-12",
      start: t("2026-12-09T22:00:00Z"),
      end: t("2026-12-12T21:59:00Z"),
    });
    // Either order; today ends now.
    expect(parseSpan({ start: "2026-12-17", end: "2026-12-15" }, NOW)).toMatchObject({ from: "2026-12-15", to: "2026-12-17", end: NOW.getTime() });
    // Days to come are cut to today.
    expect(parseSpan({ start: "2026-12-20", end: "2026-12-25" }, NOW)).toMatchObject({ from: "2026-12-17", to: "2026-12-17" });
    const long = parseSpan({ start: "2026-01-01", end: "2026-12-12" }, NOW);
    expect(long.from).toBe("2026-11-12");
    expect((long.end + 60_000 - long.start) / (24 * HOUR)).toBe(MAX_DAYS);
  });

  it("falls back to 24 hours for days that are not real or not yet begun", () => {
    expect(parseSpan({ start: "2026-02-30", end: "2026-03-01" }, NOW).preset).toBe("day");
    expect(parseSpan({ start: "17/12/2026", end: "2026-12-17" }, NOW).preset).toBe("day");
    expect(parseSpan({ start: "2026-12-10" }, NOW).preset).toBe("day");
    // Just after midnight today has no time yet.
    expect(parseSpan({ start: "2026-12-17", end: "2026-12-17" }, new Date("2026-12-16T22:00:00Z")).preset).toBe("day");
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
      { id: "sensor.living_room_living_room_ac_indoor_temperature", attr: null, name: "סלון", kind: "temperature", unit: "°C", haUnit: null, indoor: true },
      { id: "sensor.living_room_living_room_ac_indoor_humidity", attr: null, name: "סלון", kind: "humidity", unit: "%", haUnit: "%", indoor: false },
      { id: "climate.bedroom_bedroom_ac", attr: "current_temperature", name: "חדר שינה", kind: "temperature", unit: "°C", haUnit: null, indoor: true },
      { id: "climate.bedroom_bedroom_ac", attr: "current_humidity", name: "חדר שינה", kind: "humidity", unit: "%", haUnit: null, indoor: false },
      { id: "sensor.living_room_living_room_ac_outdoor_temperature", attr: null, name: "בחוץ", kind: "temperature", unit: "°C", haUnit: null, indoor: false },
      { id: "sensor.speedtest_download", attr: null, name: "הורדה", kind: "download", unit: "Mbit/s", haUnit: "Mbit/s", indoor: false },
      { id: "sensor.speedtest_ping", attr: null, name: "פינג", kind: "ping", unit: "ms", haUnit: null, indoor: false },
    ]);
  });

  it("adds the water heater's power, when it has a power sensor", () => {
    const heater = state("switch.switcher_v4_d257", "off");
    const power = state("sensor.switcher_v4_d257_power", "0", { unit_of_measurement: "W", device_class: "power" });
    expect(metricsOf([heater, power], NOW)).toEqual<Metric[]>([
      { id: "sensor.switcher_v4_d257_power", attr: null, name: "דוד", kind: "power", unit: "W", haUnit: "W", indoor: false },
    ]);
    expect(metricsOf([heater], NOW)).toEqual([]);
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

  it("marks hours up to a day and a half, then weekdays, then dates, in Israel time", () => {
    const end = NOW.getTime();
    const labels = (hours: number) => xTicks(end - hours * HOUR, end).map((x) => x.label);
    expect(labels(6)).toEqual(["07:00", "08:00", "09:00", "10:00", "11:00"]);
    expect(labels(12)).toEqual(["02:00", "04:00", "06:00", "08:00", "10:00"]);
    expect(labels(24)).toEqual(["18:00", "00:00", "06:00"]);
    expect(xTicks(end - 24 * HOUR, end)[0].at).toBeCloseTo(6 / 24);
    expect(labels(72)).toEqual(["ג׳", "ד׳", "ה׳"]);
    expect(labels(7 * 24)).toEqual(["ו׳", "שבת", "א׳", "ב׳", "ג׳", "ד׳", "ה׳"]);
    expect(labels(30 * 24)).toEqual(["19/11", "24/11", "29/11", "04/12", "09/12", "14/12"]);
  });
});

// ---------- The view ----------

const STATES: HaState[] = [
  state("sensor.living_room_living_room_ac_indoor_temperature", "21", { device_class: "temperature", unit_of_measurement: "°C" }),
  state("sensor.bedroom_bedroom_ac_indoor_temperature", "19"),
  state("sensor.living_room_living_room_ac_outdoor_temperature", "13"),
  state("sensor.not_listed_temperature", "40"),
  state("light.test_living_internal", "off", { friendly_name: "Inner" }),
  state("light.test_living_window", "on", { brightness: 255 }),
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
  "light.test_living_window": [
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
  const view = buildHistoryView(STATES, HISTORY, parseSpan({}, NOW), NOW);

  it("puts the temperatures on one chart, in table order, with gaps where Home Assistant had nothing", () => {
    expect(view.span.preset).toBe("day");
    expect([view.live, view.since]).toEqual([true, null]);
    expect(view.times).toHaveLength(POINTS);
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
    expect(living.values[90]).toBeNull();
    expect(living.texts[90]).toBeNull();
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
      haUnit: "%",
      indoor: false,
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
        { id: "climate.x", attr: "current_temperature", name: "חדר", kind: "temperature", unit: "°C", haUnit: null, indoor: true },
        { id: "sensor.speedtest_download", attr: null, name: "הורדה", kind: "download", unit: "Mbit/s", haUnit: "Mbit/s", indoor: false },
        { id: "sensor.speedtest_upload", attr: null, name: "העלאה", kind: "upload", unit: "Mbit/s", haUnit: "Mbit/s", indoor: false },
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

  it("draws every reading in the unit the app shows, and a room's °F spike as °C", () => {
    const room = { kind: "temperature", haUnit: "°C", indoor: true } as const;
    expect(shownValue(room, 21)).toBe(21);
    expect(shownValue(room, 59)).toBe(15);
    expect(shownValue({ ...room, haUnit: "°F" }, 68)).toBe(20);
    // Outside is never second-guessed.
    expect(shownValue({ ...room, indoor: false }, 59)).toBe(59);
    expect(shownValue({ kind: "download", haUnit: "bit/s", indoor: false }, 480_000_000)).toBe(480);
    const [chart] = lineCharts(
      [{ id: "sensor.t", attr: null, name: "סלון", kind: "temperature", unit: "°C", haUnit: "°C", indoor: true }],
      { "sensor.t": [row("16", "1970-01-01T00:00:00Z"), row("59", "1970-01-01T00:00:00.050Z")] },
      0,
      100,
      3,
    );
    expect(chart.series[0].values).toEqual([16, 15, 15]);
  });

  it("says from when Home Assistant has history, and whether the range ends now", () => {
    const span = parseSpan({ start: "2026-12-01", end: "2026-12-10" }, NOW);
    const built = buildHistoryView(STATES, { "climate.garage_ac": [row("heat", "2026-12-07T10:00:00Z")] }, span, NOW);
    expect(built.live).toBe(false);
    expect(built.since).toBe("ב-Home Assistant יש היסטוריה מ־07/12/2026 12:00");
    expect(built.times.at(-1)).toBe("10/12/2026 23:59");
    expect(fromWhen("היום 09:00")).toBe("מהיום 09:00");
    expect(fromWhen("אתמול 21:00")).toBe("מאתמול 21:00");
    expect(fromWhen("03/12/2026 19:00")).toBe("מ־03/12/2026 19:00");
    expect(buildHistoryView(STATES, {}, span, NOW).since).toBeNull();
  });

  it("orders unlisted lights and unknown modes after the rest", () => {
    const built = buildHistoryView(
      [state("light.b_lamp", "off", { friendly_name: "ב" }), state("light.a_lamp", "off", { friendly_name: "א" }), state("climate.x", "off"), state("climate.y", "off"), state("climate.z", "off")],
      {
        "climate.x": [row("zzz", "2026-12-17T09:00:00Z"), row("aaa", "2026-12-17T09:30:00Z")],
        "climate.y": [row("dry", "2026-12-17T09:00:00Z")],
      },
      parseSpan({}, NOW),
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
    const res = await loadHistory({ env: ENV, fetchFn, now: NOW, span: parseSpan({ range: "week" }, NOW) });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.view.span.preset).toBe("week");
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
