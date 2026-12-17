import { describe, expect, it } from "vitest";
import lights from "./fixtures/ha-lights.json";
import { LIGHTS, lightIds, lightNames } from "./smart-home-lights";

const env = (value: string | undefined) => ({ HA_LIGHTS: value });

describe("lightIds", () => {
  it("reads every light from HA_LIGHTS", () => {
    expect(lightIds(env(JSON.stringify(lights)))).toEqual(lights);
    expect(Object.keys(lights)).toEqual(LIGHTS.map((l) => l.key));
  });

  it("is empty when HA_LIGHTS is missing or not a JSON object", () => {
    expect(lightIds({})).toEqual({});
    expect(lightIds(env(""))).toEqual({});
    expect(lightIds(env("not json"))).toEqual({});
    expect(lightIds(env("null"))).toEqual({});
    expect(lightIds(env("7"))).toEqual({});
  });

  it("drops unknown keys and anything that is not a light entity id", () => {
    const raw = { stairs: "light.a_1", entrance: "switch.a", office_ceiling: 5, bedroom_ceiling: "light.Bad", attic: "light.b" };
    expect(lightIds(env(JSON.stringify(raw)))).toEqual({ stairs: "light.a_1" });
  });
});

describe("lightNames", () => {
  it("gives each configured light its Hebrew name and room, in table order", () => {
    const names = lightNames(env(JSON.stringify({ stairs: "light.s", living_window: "light.w" })));
    expect(names).toEqual({ "light.w": { name: "ליד החלון", room: "living" }, "light.s": { name: "מדרגות", room: "entrance" } });
    expect(Object.keys(names)).toEqual(["light.w", "light.s"]);
  });
});
