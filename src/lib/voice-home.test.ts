import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/ha-states.json";
import type { HaState } from "@/lib/ha";
import { buildView, type Command, type SmartHomeView } from "@/lib/smart-home";
import { deviceList, HOME_ERRORS, homeLines, homePrompt, houseNow, MAX_COMMANDS, parseHome, runCommands, runHome, undoFor } from "@/lib/voice-home";

const NOW = new Date("2026-12-02T10:00:00Z");
const view = () => buildView(fixture as HaState[], NOW);

const WINDOW = "light.wiz_tunable_white_5cf14a"; // living, on 50%
const INTERNAL = "light.wiz_tunable_white_5b4ca4"; // living, off
const STANDING = "light.wiz_dimmable_white_5a76d2"; // living, unavailable
const BEDROOM = "light.wiz_tunable_white_5b2620"; // off
const BALCONY = "light.balcony"; // on, not dimmable
const LIVING_AC = "climate.living_room_living_room_ac"; // cool 24, fan auto
const BEDROOM_AC = "climate.bedroom_bedroom_ac"; // off
const env = { HA_URL: "http://ha", HA_TOKEN: "t" };

describe("deviceList", () => {
  it("lists what the voice may touch with room, name and state", () => {
    const list = deviceList(view());
    expect(list).toContain(`${WINDOW} | סלון | ליד החלון | on 50% dimmable`);
    expect(list).toContain(`${INTERNAL} | סלון | פנימית | off dimmable`);
    expect(list).toContain(`${BALCONY} | עוד | Balcony | on`);
    expect(list).toContain(`${LIVING_AC} | סלון | מזגן | cool 24° fan auto (temp 16-30 step 1; modes auto,cool,dry,heat,fan_only; fans silent,low,medium,high,full,auto)`);
    expect(list).toContain(`${BEDROOM_AC} | חדר שינה | מזגן | off (`);
    expect(list).toContain("script.all_lights_off | scene | לכבות הכל");
    expect(list).toContain("automation.presence_everyone_left_lights_off | rule | כולם יצאו: האורות כבים | off");
    expect(list).not.toContain(STANDING);
    expect(list).not.toContain("fade_lights");
  });

  it("writes an AC with no fans, target or fan mode plainly", () => {
    const v = view();
    const ac = v.rooms.find((r) => r.key === "living")!.acs[0];
    Object.assign(ac, { fans: [], fan: "", target: null });
    expect(deviceList(v)).toContain(`${LIVING_AC} | סלון | מזגן | cool ?° (temp 16-30 step 1; modes auto,cool,dry,heat,fan_only)`);
  });
});

describe("devices that don't answer", () => {
  it("are left out of the list and refused", () => {
    const v = view();
    v.rooms.find((r) => r.key === "bedroom")!.acs[0].available = false;
    v.scripts[0].available = false;
    v.automations[0].available = false;
    const list = deviceList(v);
    expect(list).not.toContain(BEDROOM_AC);
    expect(list).not.toContain(v.scripts[0].id);
    expect(list).not.toContain(v.automations[0].id);
    expect(parseHome({ home: [{ kind: "ac.on", entity: BEDROOM_AC }] }, v)).toEqual([]);
  });
});

describe("homePrompt", () => {
  it("asks for a home list and gives the devices", () => {
    const p = homePrompt(view());
    expect(p).toContain('"home"');
    expect(p).toContain("light.brightness");
    expect(p).toContain(WINDOW);
  });
});

describe("parseHome", () => {
  const parse = (home: unknown) => parseHome({ home }, view());

  it("keeps valid commands on devices in the house", () => {
    expect(
      parse([
        { kind: "light.off", entity: WINDOW },
        { kind: "light.brightness", entity: INTERNAL, value: "40" },
        { kind: "ac.on", entity: BEDROOM_AC },
        { kind: "ac.temp", entity: BEDROOM_AC, value: 23 },
        { kind: "ac.mode", entity: LIVING_AC, value: "heat" },
        { kind: "ac.fan", entity: LIVING_AC, value: "low" },
        { kind: "script.run", entity: "script.night_lights" },
        { kind: "script.run", entity: "script.all_lights_off" },
        { kind: "automation.on", entity: "automation.presence_everyone_left_lights_off" },
      ]),
    ).toEqual([
      { kind: "light.off", entity: WINDOW },
      { kind: "light.brightness", entity: INTERNAL, value: 40 },
      { kind: "ac.on", entity: BEDROOM_AC },
      { kind: "ac.temp", entity: BEDROOM_AC, value: 23 },
      { kind: "ac.mode", entity: LIVING_AC, value: "heat" },
      { kind: "ac.fan", entity: LIVING_AC, value: "low" },
      { kind: "script.run", entity: "script.all_lights_off" },
      { kind: "automation.on", entity: "automation.presence_everyone_left_lights_off" },
    ]);
  });

  it.each([
    ["unknown kind", { kind: "lock.open", entity: "lock.front" }],
    ["device not in the house", { kind: "light.off", entity: "light.nowhere" }],
    ["unavailable device", { kind: "light.off", entity: STANDING }],
    ["hidden script", { kind: "script.run", entity: "script.fade_lights" }],
    ["kind for another device type", { kind: "light.off", entity: "script.all_lights_off" }],
    ["AC kind on a light", { kind: "ac.on", entity: WINDOW }],
    ["brightness out of range", { kind: "light.brightness", entity: WINDOW, value: 140 }],
    ["temperature outside this AC", { kind: "ac.temp", entity: LIVING_AC, value: 31 }],
    ["mode this AC lacks", { kind: "ac.mode", entity: LIVING_AC, value: "eco" }],
    ["fan this AC lacks", { kind: "ac.fan", entity: LIVING_AC, value: "turbo" }],
    ["text value", { kind: "ac.temp", entity: LIVING_AC, value: "חם" }],
    ["not an object", "light.off"],
    ["null", null],
  ])("drops %s", (_, cmd) => expect(parse([cmd])).toEqual([]));

  it("drops repeats, caps the count, and reads a missing list as none", () => {
    expect(parse([{ kind: "light.off", entity: WINDOW }, { kind: "light.off", entity: WINDOW }])).toHaveLength(1);
    const many = Array.from({ length: 30 }, (_, i) => ({ kind: "ac.temp", entity: LIVING_AC, value: 16 + (i % 15) }));
    expect(parse(many).length).toBeLessThanOrEqual(MAX_COMMANDS);
    expect(parseHome({}, view())).toEqual([]);
    expect(parseHome(null, view())).toEqual([]);
    expect(parse("nope")).toEqual([]);
  });

  it("drops a fan when the AC lists none", () => {
    const v = view();
    v.rooms.find((r) => r.key === "living")!.acs[0].fans = [];
    expect(parseHome({ home: [{ kind: "ac.fan", entity: LIVING_AC, value: "low" }] }, v)).toEqual([]);
  });
});

describe("undoFor", () => {
  it("puts each touched device back as it was before", () => {
    const cmds: Command[] = [
      { kind: "light.off", entity: WINDOW },
      { kind: "light.on", entity: INTERNAL },
      { kind: "light.off", entity: BALCONY },
      { kind: "ac.on", entity: BEDROOM_AC },
      { kind: "ac.temp", entity: BEDROOM_AC, value: 22 },
      { kind: "ac.mode", entity: LIVING_AC, value: "heat" },
      { kind: "automation.on", entity: "automation.presence_everyone_left_lights_off" },
      { kind: "automation.off", entity: "automation.lights_2_dinner_time_19_00" },
    ];
    expect(undoFor(view(), cmds)).toEqual([
      { kind: "light.brightness", entity: WINDOW, value: 50 },
      { kind: "light.off", entity: INTERNAL },
      { kind: "light.on", entity: BALCONY },
      { kind: "ac.off", entity: BEDROOM_AC },
      { kind: "ac.mode", entity: LIVING_AC, value: "cool" },
      { kind: "ac.temp", entity: LIVING_AC, value: 24 },
      { kind: "ac.fan", entity: LIVING_AC, value: "auto" },
      { kind: "automation.off", entity: "automation.presence_everyone_left_lights_off" },
      { kind: "automation.on", entity: "automation.lights_2_dinner_time_19_00" },
    ]);
  });

  it("puts every light back after a scene or a rule run now", () => {
    const want = [
      { kind: "light.brightness", entity: WINDOW, value: 50 },
      { kind: "light.off", entity: INTERNAL },
      { kind: "light.off", entity: "light.wiz_tunable_white_2b87a0" },
      { kind: "light.off", entity: BEDROOM },
      { kind: "light.on", entity: BALCONY },
    ];
    expect(undoFor(view(), [{ kind: "script.run", entity: "script.all_lights_off" }])).toEqual(want);
    expect(undoFor(view(), [{ kind: "automation.trigger", entity: "automation.lights_2_dinner_time_19_00" }, { kind: "light.off", entity: WINDOW }])).toEqual(want);
  });

  it("leaves out a temperature or fan the AC didn't report, and devices that are gone", () => {
    const v = view();
    Object.assign(v.rooms.find((r) => r.key === "living")!.acs[0], { target: null, fan: "" });
    expect(undoFor(v, [{ kind: "ac.off", entity: LIVING_AC }, { kind: "light.off", entity: "light.gone" }])).toEqual([
      { kind: "ac.mode", entity: LIVING_AC, value: "cool" },
    ]);
  });
});

describe("homeLines", () => {
  it("says what was done in plain Hebrew", () => {
    expect(
      homeLines(view(), [
        { kind: "light.off", entity: WINDOW },
        { kind: "light.on", entity: INTERNAL },
        { kind: "light.brightness", entity: BEDROOM, value: 30 },
        { kind: "ac.on", entity: BEDROOM_AC },
        { kind: "ac.off", entity: LIVING_AC },
        { kind: "ac.temp", entity: BEDROOM_AC, value: 22.5 },
        { kind: "ac.mode", entity: LIVING_AC, value: "heat" },
        { kind: "ac.fan", entity: LIVING_AC, value: "low" },
        { kind: "script.run", entity: "script.evening_lights" },
        { kind: "automation.trigger", entity: "automation.lights_2_dinner_time_19_00" },
        { kind: "automation.on", entity: "automation.presence_everyone_left_lights_off" },
        { kind: "automation.off", entity: "automation.presence_everyone_left_lights_off" },
      ]),
    ).toEqual([
      "סלון, ליד החלון: כבה",
      "סלון, פנימית: נדלק",
      "חדר שינה, תקרה: עוצמה 30%",
      "חדר שינה, מזגן: נדלק",
      "סלון, מזגן: כבה",
      "חדר שינה, מזגן: 22.5°",
      "סלון, מזגן: חימום",
      "סלון, מזגן: מאוורר נמוך",
      "אורות ערב: הופעל",
      "ארוחת ערב (19:00): רץ עכשיו",
      "כולם יצאו: האורות כבים: הכלל פעיל",
      "כולם יצאו: האורות כבים: הכלל כבוי",
    ]);
  });
});

function haFetch(fail: (body: string) => boolean = () => false) {
  return vi.fn(async (_url: string, init: RequestInit) => new Response("[]", { status: fail(String(init.body)) ? 502 : 200 }));
}

describe("runCommands", () => {
  it("sends each command and goes on after a failure", async () => {
    const f = haFetch((b) => b.includes(INTERNAL));
    const r = await runCommands([{ kind: "light.off", entity: WINDOW }, { kind: "light.on", entity: INTERNAL }, { kind: "light.off", entity: BALCONY }], env, f);
    expect(r).toEqual({ done: [{ kind: "light.off", entity: WINDOW }, { kind: "light.off", entity: BALCONY }], failed: 1 });
    expect(f.mock.calls[0][0]).toBe("http://ha/api/services/light/turn_off");
  });

  it("fails everything when Home Assistant is not set up", async () => {
    expect(await runCommands([{ kind: "light.off", entity: WINDOW }], {}, haFetch())).toEqual({ done: [], failed: 1 });
  });
});

describe("runHome", () => {
  it("runs, says what was done, and gives the undo for what ran", async () => {
    const r = await runHome(view(), [{ kind: "light.off", entity: BALCONY }], env, haFetch());
    expect(r).toEqual({ lines: ["עוד, Balcony: כבה"], undo: [{ kind: "light.on", entity: BALCONY }], error: "" });
  });

  it("says when some or all commands did not reach the house", async () => {
    const two: Command[] = [{ kind: "light.off", entity: BALCONY }, { kind: "light.off", entity: WINDOW }];
    const some = await runHome(view(), two, env, haFetch((b) => b.includes(WINDOW)));
    expect(some).toEqual({ lines: ["עוד, Balcony: כבה"], undo: [{ kind: "light.on", entity: BALCONY }], error: HOME_ERRORS.some });
    const none = await runHome(view(), two, env, haFetch(() => true));
    expect(none).toEqual({ lines: [], undo: [], error: HOME_ERRORS.none });
  });

  it("uses the real env and fetch by default", async () => {
    const before = { ...process.env };
    delete process.env.HA_URL;
    delete process.env.HA_TOKEN;
    expect((await runHome(view(), [{ kind: "light.off", entity: BALCONY }])).error).toBe(HOME_ERRORS.none);
    expect(await runCommands([])).toEqual({ done: [], failed: 0 });
    process.env = before;
  });
});

describe("houseNow", () => {
  const v: SmartHomeView = view();
  it("gives the house when it answers in time", async () => {
    expect(await houseNow(async () => ({ ok: true, view: v }))).toBe(v);
  });
  it("gives nothing when the house is off, fails, or is slow", async () => {
    expect(await houseNow(async () => ({ ok: false }))).toBeUndefined();
    expect(await houseNow(() => Promise.reject(new Error("down")))).toBeUndefined();
    expect(await houseNow(() => new Promise(() => {}), 10)).toBeUndefined();
  });
});
