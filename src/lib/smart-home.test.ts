import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/ha-states.json";
import type { FetchFn, HaState } from "./ha";
import {
  applyCommand,
  buildView,
  COMMAND_KINDS,
  devicesOnText,
  FAILURE_TEXT,
  formatDegrees,
  isApplied,
  lastRunText,
  lightsOnText,
  loadSmartHome,
  onNowItems,
  roomSummary,
  turnAllOffCommands,
  turnBackOnCommands,
  turnedOffText,
  UNDO_MS,
  runSmartHome,
  stepTemperature,
  tapText,
  toCall,
  withTaps,
  type Command,
} from "./smart-home";

const STATES = fixture as HaState[];
// Tuesday 2026-12-01, 21:00 in Jerusalem.
const NOW = new Date("2026-12-01T19:00:00Z");
const ENV = { HA_URL: "https://ha.example", HA_TOKEN: "tok" };

const view = () => buildView(STATES, NOW);

describe("formatting", () => {
  it("writes degrees without trailing zeros", () => {
    expect(formatDegrees(17)).toBe("17°");
    expect(formatDegrees(16.5)).toBe("16.5°");
    expect(formatDegrees(16.54)).toBe("16.5°");
  });

  it("says when an automation last ran, in Jerusalem time", () => {
    expect(lastRunText("2026-12-01T17:00:00.385928+00:00", NOW)).toBe("היום 19:00");
    expect(lastRunText("2026-11-30T22:30:00Z", NOW)).toBe("היום 00:30");
    expect(lastRunText("2026-11-30T19:00:00Z", NOW)).toBe("אתמול 21:00");
    expect(lastRunText("2026-11-20T08:05:00Z", NOW)).toBe("20/11/2026 10:05");
    expect(lastRunText(null, NOW)).toBe("עוד לא רץ");
    expect(lastRunText("not a date", NOW)).toBe("עוד לא רץ");
  });

  it("counts lights in words", () => {
    expect(lightsOnText(0)).toBe("כל האורות כבויים");
    expect(lightsOnText(1)).toBe("אור אחד דולק");
    expect(lightsOnText(4)).toBe("4 אורות דולקים");
  });

  it("counts devices on (lights and ACs) for the floor plan", () => {
    const room = (lights: boolean[], acs: boolean[]) => ({
      lights: lights.map((on) => ({ on })),
      acs: acs.map((on) => ({ on })),
    });
    const of = (...rooms: ReturnType<typeof room>[]) => devicesOnText({ rooms: rooms as never });
    expect(of()).toBe("הכול כבוי");
    expect(of(room([false, false], [false]))).toBe("הכול כבוי");
    expect(of(room([true, false], [false]))).toBe("מכשיר אחד פועל");
    expect(of(room([true], [true]), room([false], []))).toBe("2 מכשירים פועלים");
    expect(of(room([true, true, true], [true]), room([true], []))).toBe("5 מכשירים פועלים");
    // The water heater counts too.
    expect(devicesOnText({ rooms: [], boiler: { on: true } })).toBe("מכשיר אחד פועל");
    expect(devicesOnText({ rooms: [room([true], [])] as never, boiler: { on: false } })).toBe("מכשיר אחד פועל");
    expect(devicesOnText({ rooms: [room([true], [])] as never, boiler: { on: true } })).toBe("2 מכשירים פועלים");
    expect(devicesOnText({ rooms: [], boiler: null })).toBe("הכול כבוי");
  });
});

describe("buildView", () => {
  it("lists temperatures by room then outside, skipping sensors with no number", () => {
    expect(view().temperatures).toEqual([
      { id: "sensor.living_room_living_room_ac_indoor_temperature", name: "סלון", value: "17°" },
      { id: "sensor.bedroom_bedroom_ac_indoor_temperature", name: "חדר שינה", value: "15.5°" },
      { id: "sensor.living_room_living_room_ac_outdoor_temperature", name: "בחוץ", value: "13.5°" },
    ]);
  });

  it("orders scripts as the table does and hides the ones that need inputs", () => {
    expect(view().scripts).toEqual([
      { id: "script.evening_lights", name: "אורות ערב", running: false, available: true },
      { id: "script.dinner_lights", name: "ארוחת ערב", running: true, available: true },
      { id: "script.all_lights_off", name: "לכבות הכל", running: false, available: true },
    ]);
  });

  it("shows automations with their switch and last run, without the notification buttons", () => {
    expect(view().automations).toEqual([
      { id: "automation.lights_1_evening_90_min_before_sunset", name: "ערב (שעה וחצי לפני השקיעה)", on: true, last: "עוד לא רץ", available: true },
      { id: "automation.lights_2_dinner_time_19_00", name: "ארוחת ערב (19:00)", on: true, last: "היום 19:00", available: true },
      { id: "automation.presence_everyone_left_lights_off", name: "כולם יצאו: האורות כבים", on: false, last: "עוד לא רץ", available: true },
    ]);
  });

  it("groups lights and ACs by room, unknown ones under עוד", () => {
    const v = view();
    expect(v.rooms.map((r) => r.name)).toEqual(["סלון", "מטבח", "חדר שינה", "עוד"]);
    expect(v.lightsOn).toBe(2);

    const living = v.rooms[0];
    expect(living.lights).toEqual([
      { id: "light.test_living_window", name: "ליד החלון", on: true, brightness: 50, dimmable: true, available: true },
      { id: "light.test_living_internal", name: "פנימית", on: false, brightness: null, dimmable: true, available: true },
      { id: "light.test_living_standing", name: "מנורה עומדת", on: false, brightness: null, dimmable: true, available: false },
    ]);
    expect(living.acs[0]).toMatchObject({ name: "מזגן", on: true, mode: "cool", target: 24, min: 16, max: 30, step: 1, fan: "auto" });
    expect(living.acs[0].modes.map((m) => m.label)).toEqual(["אוטומטי", "קירור", "ייבוש", "חימום", "מאוורר"]);
    expect(living.acs[0].fans.map((m) => m.label)).toEqual(["שקט", "נמוך", "בינוני", "גבוה", "מלא", "אוטומטי"]);

    const bedroom = v.rooms[2];
    expect(bedroom.acs[0]).toMatchObject({ on: false, mode: "", target: 26, fan: "low" });

    expect(v.rooms[3].lights).toEqual([
      { id: "light.balcony", name: "Balcony", on: true, brightness: null, dimmable: false, available: true },
    ]);
  });

  it("gives each room its readings: from its sensors, its AC's sensors, or the AC itself", () => {
    const v = view();
    const living = v.rooms.find((r) => r.key === "living")!;
    expect(living.measures).toEqual([
      { id: "sensor.living_room_living_room_ac_indoor_temperature", kind: "temperature", value: 17, unit: "°C" },
      { id: "sensor.living_room_living_room_ac_indoor_humidity", kind: "humidity", value: 48, unit: "%" },
      { id: "sensor.living_room_living_room_ac_realtime_power", kind: "power", value: 450, unit: "W" },
    ]);
    expect(v.rooms.find((r) => r.key === "bedroom")!.measures).toEqual([
      { id: "sensor.bedroom_bedroom_ac_indoor_temperature", kind: "temperature", value: 15.5, unit: "°C" },
    ]);
    // The kitchen has no AC and no sensor.
    expect(v.rooms.find((r) => r.key === "kitchen")!.measures).toEqual([]);

    const rooms = buildView(
      [
        // An AC not in the table, with its own humidity sensor: both under עוד.
        { entity_id: "climate.attic", state: "off", attributes: { current_temperature: 23 } },
        { entity_id: "sensor.attic_humidity", state: "60", attributes: {} },
        // A sensor of no room is not shown.
        { entity_id: "sensor.garden_temperature", state: "12", attributes: {} },
        // A room with only a reading still shows.
        { entity_id: "sensor.office_office_ac_indoor_temperature", state: "22", attributes: {} },
      ],
      NOW,
    ).rooms;
    expect(rooms.map((r) => [r.key, r.measures.map((m) => `${m.kind} ${m.value}`)])).toEqual([
      ["office", ["temperature 22"]],
      ["other", ["temperature 23", "humidity 60"]],
    ]);
  });

  it("reads the internet speed test, or has none", () => {
    expect(view().internet).toMatchObject({ quality: "great", at: "2026-12-01T17:00:00+00:00" });
    expect(view().internet!.measures.map((m) => m.kind)).toEqual(["download", "upload", "ping"]);
    expect(buildView([], NOW).internet).toBeNull();
  });

  it("without HA_LIGHTS, lights keep their HA names under עוד", () => {
    vi.stubEnv("HA_LIGHTS", "");
    const other = buildView(STATES, NOW).rooms.find((r) => r.key === "other")!;
    expect(other.lights.map((l) => l.name)).toContain("Living Room Light - Window");
    expect(buildView(STATES, NOW).rooms.find((r) => r.key === "living")!.lights).toEqual([]);
    vi.unstubAllEnvs();
  });

  it("copes with missing attributes and unknown values", () => {
    const v = buildView(
      [
        { entity_id: "climate.attic", state: "unavailable", attributes: { hvac_modes: ["off", "turbo", 3], temperature: "22.5" } },
        { entity_id: "light.attic_b", state: "on", attributes: { supported_color_modes: ["brightness"], brightness: 1 } },
        { entity_id: "light.attic_a", state: "on", attributes: { friendly_name: "", supported_color_modes: "x" } },
        { entity_id: "script.zz", state: "unknown", attributes: { friendly_name: "Zz" } },
        { entity_id: "script.aa", state: "off", attributes: { friendly_name: "Aa" } },
      ],
      NOW,
    );
    expect(v.rooms[0].acs[0]).toMatchObject({
      name: "climate.attic",
      on: false,
      available: false,
      target: 22.5,
      min: 16,
      max: 30,
      step: 1,
      fan: "",
      fans: [],
      modes: [{ value: "turbo", label: "turbo" }],
    });
    expect(v.rooms[0].lights.map((l) => [l.name, l.brightness, l.dimmable])).toEqual([
      ["light.attic_a", null, false],
      ["light.attic_b", 1, true],
    ]);
    expect(v.scripts.map((s) => [s.name, s.available])).toEqual([
      ["Aa", true],
      ["Zz", false],
    ]);
    expect(v.temperatures).toEqual([]);
  });
});

describe("toCall", () => {
  const call = (kind: string, entity: string, value?: unknown) => toCall({ kind, entity, value });

  it("maps each allowed action to one service", () => {
    expect(call("script.run", "script.evening_lights")).toEqual({
      domain: "script",
      service: "turn_on",
      data: { entity_id: "script.evening_lights" },
    });
    expect(call("automation.trigger", "automation.x")?.service).toBe("trigger");
    expect(call("automation.on", "automation.x")?.service).toBe("turn_on");
    expect(call("automation.off", "automation.x")?.service).toBe("turn_off");
    expect(call("light.on", "light.x")?.service).toBe("turn_on");
    expect(call("light.off", "light.x")?.service).toBe("turn_off");
    expect(call("light.brightness", "light.x", 40)?.data).toEqual({ entity_id: "light.x", brightness_pct: 40 });
    expect(call("ac.on", "climate.x")).toEqual({ domain: "climate", service: "turn_on", data: { entity_id: "climate.x" } });
    expect(call("ac.off", "climate.x")?.service).toBe("turn_off");
    expect(call("ac.temp", "climate.x", 23.5)?.data).toEqual({ entity_id: "climate.x", temperature: 23.5 });
    expect(call("ac.mode", "climate.x", "heat")?.data).toEqual({ entity_id: "climate.x", hvac_mode: "heat" });
    expect(call("ac.fan", "climate.x", "silent")?.data).toEqual({ entity_id: "climate.x", fan_mode: "silent" });
    expect(call("boiler.off", "switch.switcher_v4_d257")).toEqual({
      domain: "switch",
      service: "turn_off",
      data: { entity_id: "switch.switcher_v4_d257" },
    });
    expect(call("boiler.timer", "switch.switcher_v4_d257", 45)).toEqual({
      domain: "switcher_kis",
      service: "turn_on_with_timer",
      data: { entity_id: "switch.switcher_v4_d257", timer_minutes: 45 },
    });
    expect(COMMAND_KINDS).toHaveLength(14);
  });

  it("refuses anything else", () => {
    expect(toCall(null)).toBeNull();
    expect(toCall("light.on")).toBeNull();
    expect(call("homeassistant.restart", "light.x")).toBeNull();
    expect(call("light.on", 3 as unknown as string)).toBeNull();
    expect(call("light.on", "switch.x")).toBeNull();
    // The water heater is the only switch, and its timer is whole minutes, 1-150.
    expect(call("boiler.off", "switch.living_room_living_room_ac_self_clean")).toBeNull();
    expect(call("boiler.off", "light.switcher_x")).toBeNull();
    expect(call("boiler.timer", "switch.switcher_v4_d257", 0)).toBeNull();
    expect(call("boiler.timer", "switch.switcher_v4_d257", 151)).toBeNull();
    expect(call("boiler.timer", "switch.switcher_v4_d257", 30.5)).toBeNull();
    expect(call("boiler.timer", "switch.switcher_v4_d257", "30")).toBeNull();
    expect(call("light.on", "light.x; rm")).toBeNull();
    expect(call("light.on", "light.")).toBeNull();
    expect(call("script.run", "script.fade_lights")).toBeNull();
    expect(call("light.brightness", "light.x", 0)).toBeNull();
    expect(call("light.brightness", "light.x", 101)).toBeNull();
    expect(call("light.brightness", "light.x", 50.5)).toBeNull();
    expect(call("light.brightness", "light.x", "50")).toBeNull();
    expect(call("ac.temp", "climate.x", 9)).toBeNull();
    expect(call("ac.temp", "climate.x", 36)).toBeNull();
    expect(call("ac.temp", "climate.x", 23.3)).toBeNull();
    expect(call("ac.temp", "climate.x", "23")).toBeNull();
    expect(call("ac.mode", "climate.x", "off")).toBeNull();
    expect(call("ac.mode", "climate.x", 1)).toBeNull();
    expect(call("ac.fan", "climate.x", "turbo")).toBeNull();
    expect(call("ac.fan", "climate.x", 1)).toBeNull();
  });
});

describe("applyCommand", () => {
  const apply = (cmd: Command) => applyCommand(view(), cmd);
  const lightOf = (v: ReturnType<typeof view>, id: string) => v.rooms.flatMap((r) => r.lights).find((l) => l.id === id)!;
  const acOf = (v: ReturnType<typeof view>, id: string) => v.rooms.flatMap((r) => r.acs).find((a) => a.id === id)!;

  it("turns lights on and off and sets brightness", () => {
    const inner = "light.test_living_internal";
    let v = apply({ kind: "light.on", entity: inner });
    expect(lightOf(v, inner)).toMatchObject({ on: true, brightness: 100 });
    expect(v.lightsOn).toBe(3);
    v = apply({ kind: "light.off", entity: "light.test_living_window" });
    expect(lightOf(v, "light.test_living_window")).toMatchObject({ on: false, brightness: null });
    v = apply({ kind: "light.brightness", entity: inner, value: 30 });
    expect(lightOf(v, inner)).toMatchObject({ on: true, brightness: 30 });
    v = apply({ kind: "light.on", entity: "light.test_living_window" });
    expect(lightOf(v, "light.test_living_window").brightness).toBe(50);
    v = apply({ kind: "light.on", entity: "light.balcony" });
    expect(lightOf(v, "light.balcony").brightness).toBeNull();
    v = apply({ kind: "ac.on", entity: inner });
    expect(lightOf(v, inner)).toEqual(lightOf(view(), inner));
  });

  it("changes ACs", () => {
    const bed = "climate.bedroom_bedroom_ac";
    expect(acOf(apply({ kind: "ac.on", entity: bed }), bed).on).toBe(true);
    expect(acOf(apply({ kind: "ac.off", entity: "climate.living_room_living_room_ac" }), "climate.living_room_living_room_ac")).toMatchObject({
      on: false,
      mode: "",
    });
    expect(acOf(apply({ kind: "ac.temp", entity: bed, value: 22 }), bed).target).toBe(22);
    expect(acOf(apply({ kind: "ac.mode", entity: bed, value: "heat" }), bed)).toMatchObject({ on: true, mode: "heat" });
    expect(acOf(apply({ kind: "ac.fan", entity: bed, value: "high" }), bed).fan).toBe("high");
    expect(acOf(apply({ kind: "light.on", entity: bed }), bed)).toEqual(acOf(view(), bed));
  });

  it("marks a script running and flips automations", () => {
    expect(apply({ kind: "script.run", entity: "script.evening_lights" }).scripts[0].running).toBe(true);
    expect(apply({ kind: "automation.on", entity: "script.evening_lights" }).scripts[0].running).toBe(false);
    const left = "automation.presence_everyone_left_lights_off";
    expect(apply({ kind: "automation.on", entity: left }).automations[2].on).toBe(true);
    expect(apply({ kind: "automation.off", entity: "automation.lights_2_dinner_time_19_00" }).automations[1].on).toBe(false);
    expect(apply({ kind: "automation.trigger", entity: left }).automations).toEqual(view().automations);
  });

  it("turns the water heater on for its timer, and off", () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const id = "switch.switcher_v4_d257";
    expect(view().boiler).toMatchObject({ id, on: false, offAt: null });
    const on = apply({ kind: "boiler.timer", entity: id, value: 30 });
    expect(on.boiler).toMatchObject({ on: true, offAt: "2026-12-01T19:30:00.000Z" });
    expect(applyCommand(on, { kind: "boiler.off", entity: id }).boiler).toMatchObject({ on: false, offAt: null });
    // Not the heater's command, or not the heater: unchanged.
    expect(apply({ kind: "light.on", entity: id }).boiler).toEqual(view().boiler);
    expect(apply({ kind: "boiler.off", entity: "switch.switcher_other" }).boiler).toEqual(view().boiler);
    expect(applyCommand({ ...view(), boiler: null }, { kind: "boiler.off", entity: id }).boiler).toBeNull();
    vi.useRealTimers();
  });
});

describe("stepTemperature", () => {
  const ac = { target: 24, min: 16, max: 30, step: 1 };
  it("moves one step inside the range", () => {
    expect(stepTemperature(ac, 1)).toBe(25);
    expect(stepTemperature(ac, -1)).toBe(23);
    expect(stepTemperature({ ...ac, target: 30 }, 1)).toBe(30);
    expect(stepTemperature({ ...ac, target: 16 }, -1)).toBe(16);
    expect(stepTemperature({ ...ac, target: 24, step: 0.5 }, 1)).toBe(24.5);
    expect(stepTemperature({ ...ac, target: null }, 1)).toBe(24);
  });
});

describe("loading and running", () => {
  const ok = (body: unknown = STATES): FetchFn => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 }));

  it("is off without a token", async () => {
    expect(await loadSmartHome({ env: {} })).toEqual({ ok: false, reason: "off" });
    expect(await runSmartHome({ kind: "light.on", entity: "light.x" }, { env: {} })).toEqual({ ok: false, reason: "off" });
  });

  it("loads the view", async () => {
    const res = await loadSmartHome({ env: ENV, fetchFn: ok(), now: NOW });
    expect(res.ok && res.view.lightsOn).toBe(2);
  });

  it("passes failures on", async () => {
    const down: FetchFn = vi.fn(async () => new Response("", { status: 500 }));
    expect(await loadSmartHome({ env: ENV, fetchFn: down })).toEqual({ ok: false, reason: "down" });
    expect(await runSmartHome({ kind: "light.on", entity: "light.x" }, { env: ENV, fetchFn: down })).toEqual({
      ok: false,
      reason: "down",
    });
  });

  it("refuses unknown actions before calling the house", async () => {
    const fetchFn = ok();
    expect(await runSmartHome({ kind: "nope", entity: "light.x" }, { env: ENV, fetchFn })).toEqual({ ok: false, reason: "bad" });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("calls the service, then reads the house again", async () => {
    const fetchFn = ok();
    const res = await runSmartHome({ kind: "script.run", entity: "script.evening_lights" }, { env: ENV, fetchFn, now: NOW });
    expect(res.ok).toBe(true);
    expect(vi.mocked(fetchFn).mock.calls.map((c) => c[0])).toEqual([
      "https://ha.example/api/services/script/turn_on",
      "https://ha.example/api/states",
    ]);
  });

  it("uses process.env and the global fetch by default", async () => {
    vi.stubEnv("HA_URL", "https://ha.example");
    vi.stubEnv("HA_TOKEN", "tok");
    const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("[]", { status: 200 }));
    expect((await loadSmartHome()).ok).toBe(true);
    expect((await runSmartHome({ kind: "light.on", entity: "light.x" })).ok).toBe(true);
    spy.mockRestore();
    vi.unstubAllEnvs();
  });

  it("has words for every failure", () => {
    expect(Object.keys(FAILURE_TEXT)).toEqual(["off", "auth", "down", "bad", "session"]);
  });
});

describe("tap status: the water heater", () => {
  it("is done when the heater shows it", () => {
    const id = "switch.switcher_v4_d257";
    const timer: Command = { kind: "boiler.timer", entity: id, value: 30 };
    const off: Command = { kind: "boiler.off", entity: id };
    const v = view();
    expect(isApplied(v, timer)).toBe(false);
    expect(isApplied(v, off)).toBe(true);
    const on = applyCommand(v, timer);
    expect(isApplied(on, timer)).toBe(true);
    expect(isApplied(on, off)).toBe(false);
  });
});

describe("tap status", () => {
  const view = buildView(fixture as HaState[], NOW);
  const light = view.rooms.flatMap((r) => r.lights)[0];
  const ac = view.rooms.flatMap((r) => r.acs)[0];
  const automation = view.automations[0];
  const after = (cmd: Command) => applyCommand(view, cmd);

  it("knows when the house shows a light command done", () => {
    for (const kind of ["light.on", "light.off"] as const) {
      const cmd = { kind, entity: light.id };
      expect(isApplied(after(cmd), cmd)).toBe(true);
    }
    const on = { kind: "light.on" as const, entity: light.id };
    const off = { kind: "light.off" as const, entity: light.id };
    expect(isApplied(after(off), on)).toBe(false);
    expect(isApplied(after(on), off)).toBe(false);
  });

  it("allows brightness to come back one or two off", () => {
    const cmd = { kind: "light.brightness" as const, entity: light.id, value: 30 };
    expect(isApplied(after({ ...cmd, value: 31 }), cmd)).toBe(true);
    expect(isApplied(after({ ...cmd, value: 40 }), cmd)).toBe(false);
    expect(isApplied(after({ kind: "light.off", entity: light.id }), cmd)).toBe(false);
  });

  it("checks every AC command against the AC", () => {
    const cmds: Command[] = [
      { kind: "ac.on", entity: ac.id },
      { kind: "ac.off", entity: ac.id },
      { kind: "ac.temp", entity: ac.id, value: 21 },
      { kind: "ac.mode", entity: ac.id, value: "heat" },
      { kind: "ac.fan", entity: ac.id, value: "low" },
    ];
    for (const cmd of cmds) expect(isApplied(after(cmd), cmd)).toBe(true);
    const offView = after({ kind: "ac.off", entity: ac.id });
    expect(isApplied(offView, { kind: "ac.on", entity: ac.id })).toBe(false);
    expect(isApplied(after({ kind: "ac.on", entity: ac.id }), { kind: "ac.off", entity: ac.id })).toBe(false);
    expect(isApplied(view, { kind: "ac.temp", entity: ac.id, value: 35 })).toBe(false);
    expect(isApplied(view, { kind: "ac.mode", entity: ac.id, value: "dry" })).toBe(false);
    expect(isApplied(view, { kind: "ac.fan", entity: ac.id, value: "nope" })).toBe(false);
  });

  it("checks automations on and off; scripts, run now and unknown entities count as done", () => {
    const on = { kind: "automation.on" as const, entity: automation.id };
    const off = { kind: "automation.off" as const, entity: automation.id };
    expect(isApplied(after(on), on)).toBe(true);
    expect(isApplied(after(off), off)).toBe(true);
    expect(isApplied(after(off), on)).toBe(false);
    expect(isApplied(after(on), off)).toBe(false);
    expect(isApplied(view, { kind: "script.run", entity: "script.x" })).toBe(true);
    expect(isApplied(view, { kind: "automation.trigger", entity: automation.id })).toBe(true);
    expect(isApplied(view, { kind: "light.on", entity: "light.gone" })).toBe(true);
  });

  it("shows taps on their way over the server's view, not the ones done or failed", () => {
    const on = { kind: "light.on" as const, entity: light.id };
    const off = { kind: "light.off" as const, entity: light.id };
    const base = after(off);
    expect(isApplied(withTaps(base, [{ cmd: on, phase: "sending" }]), on)).toBe(true);
    expect(isApplied(withTaps(base, [{ cmd: on, phase: "waiting" }]), on)).toBe(true);
    expect(withTaps(base, [{ cmd: on, phase: "done" }, { cmd: on, phase: "failed", reason: "timeout" }])).toEqual(base);
  });

  it("says where a tap is in a few words", () => {
    const cmd = { kind: "light.on" as const, entity: light.id };
    expect(tapText({ cmd, phase: "sending" })).toBe("שולח…");
    expect(tapText({ cmd, phase: "waiting" })).toBe("מחכה למכשיר…");
    expect(tapText({ cmd, phase: "done" })).toBe("בוצע ✓");
    expect(tapText({ cmd: { kind: "script.run", entity: "script.x" }, phase: "done" })).toBe("הופעל ✓");
    expect(tapText({ cmd: { kind: "automation.trigger", entity: automation.id }, phase: "done" })).toBe("הופעל ✓");
    expect(tapText({ cmd, phase: "failed", reason: "timeout" })).toBe("לא הגיב");
    expect(tapText({ cmd, phase: "failed", reason: "down" })).toBe("לא נשלח");
  });
});

describe("what is on now, and rooms", () => {
  const light = (id: string, on: boolean, brightness: number | null = null) => ({
    id, name: id, on, brightness, dimmable: true, available: true,
  });
  const ac = (id: string, on: boolean, mode: string, target: number | null) => ({
    id, name: "מזגן", on, mode, target, min: 16, max: 30, step: 1,
    modes: [{ value: "cool", label: "קירור" }], fan: "", fans: [], available: true,
  });
  const rooms = [
    { key: "living", name: "סלון", lights: [light("l1", true, 50), light("l2", false), light("l3", true)], acs: [ac("a1", true, "cool", 24)] },
    { key: "bedroom", name: "חדר שינה", lights: [], acs: [ac("a2", false, "", null)] },
  ] as never;

  it("lists lights and ACs that are on, with room and detail", () => {
    expect(onNowItems({ rooms })).toEqual([
      { id: "l1", kind: "light", name: "l1", room: "סלון", detail: "50%" },
      { id: "l3", kind: "light", name: "l3", room: "סלון", detail: "דולק" },
      { id: "a1", kind: "ac", name: "מזגן", room: "סלון", detail: "קירור 24°" },
    ]);
  });

  it("keeps devices with a tap on the way, and writes their state", () => {
    const items = onNowItems({ rooms }, new Set(["l2", "a2"]));
    expect(items.map((i) => [i.id, i.detail])).toEqual([
      ["l1", "50%"], ["l2", "כבוי"], ["l3", "דולק"], ["a1", "קירור 24°"], ["a2", "כבוי"],
    ]);
  });

  it("writes an AC with no known mode or target", () => {
    const bare = [{ key: "x", name: "עוד", lights: [], acs: [ac("a", true, "weird", null)] }] as never;
    expect(onNowItems({ rooms: bare })[0].detail).toBe("דולק");
    const noTarget = [{ key: "x", name: "עוד", lights: [], acs: [ac("a", true, "cool", null)] }] as never;
    expect(onNowItems({ rooms: noTarget })[0].detail).toBe("קירור");
  });

  it("is empty when everything is off", () => {
    expect(onNowItems({ rooms: [] })).toEqual([]);
  });

  it("works on the fixture house", () => {
    const ids = onNowItems(view()).map((i) => i.id);
    expect(ids).toContain("light.test_living_window");
    expect(ids).toContain("climate.living_room_living_room_ac");
  });

  it.each([
    [0, 0, ""],
    [0, 1, "אור אחד"],
    [0, 3, "3 אורות"],
    [1, 0, "מזגן"],
    [1, 3, "מזגן, 3 אורות"],
    [2, 1, "2 מזגנים, אור אחד"],
  ])("summarises a room: %i ACs, %i lights", (acs, lights, text) => {
    expect(
      roomSummary({
        acs: Array.from({ length: acs }) as never,
        lights: Array.from({ length: lights }) as never,
      }),
    ).toBe(text);
  });

  it("builds off and back-on calls, all allowed by toCall", () => {
    const items = [{ id: "light.a", kind: "light" as const }, { id: "climate.b", kind: "ac" as const }];
    const off = turnAllOffCommands(items);
    expect(off).toEqual([{ kind: "light.off", entity: "light.a" }, { kind: "ac.off", entity: "climate.b" }]);
    expect(off.map(toCall)).toEqual([
      { domain: "light", service: "turn_off", data: { entity_id: "light.a" } },
      { domain: "climate", service: "turn_off", data: { entity_id: "climate.b" } },
    ]);
    const on = turnBackOnCommands(items);
    expect(on).toEqual([{ kind: "light.on", entity: "light.a" }, { kind: "ac.on", entity: "climate.b" }]);
    expect(on.every((c) => toCall(c) !== null)).toBe(true);
    expect(turnAllOffCommands([])).toEqual([]);
  });

  it("says how many were turned off", () => {
    expect(turnedOffText(1)).toBe("כובה מכשיר אחד");
    expect(turnedOffText(3)).toBe("כובו 3 מכשירים");
    expect(UNDO_MS).toBe(10_000);
  });
});
