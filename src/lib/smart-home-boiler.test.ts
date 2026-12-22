import { describe, expect, it } from "vitest";
import type { HaState } from "./ha";
import { boilerLine, boilerPower, boilerView, isTimer, leftText, MAX_TIMER_MINUTES, TIMER_MINUTES, TIMER_TOAST, TIMER_TOAST_MS, timerLabel } from "./smart-home-boiler";

const state = (entity_id: string, s: string, attributes: Record<string, unknown> = {}): HaState => ({ entity_id, state: s, attributes });
// Tuesday 2026-12-01, 21:00 in Jerusalem.
const NOW = new Date("2026-12-01T19:00:00Z");

describe("boilerView", () => {
  it("is null without a Switcher", () => {
    expect(boilerView([])).toBeNull();
    expect(boilerView([state("switch.living_room_ac_self_clean", "on")])).toBeNull();
  });

  it("reads the switch, its power and when it turns off", () => {
    const states = [
      state("switch.switcher_v4_d257", "on"),
      state("sensor.switcher_v4_d257_power", "2950", { unit_of_measurement: "W", device_class: "power" }),
      state("sensor.switcher_v4_d257_shutdown_time", "2026-12-01T19:25:00+00:00", { device_class: "timestamp" }),
    ];
    expect(boilerView(states)).toEqual({
      id: "switch.switcher_v4_d257",
      name: "דוד",
      on: true,
      available: true,
      offAt: "2026-12-01T19:25:00.000Z",
      power: { id: "sensor.switcher_v4_d257_power", kind: "power", value: 2950, unit: "W" },
    });
  });

  it("has no off time while off, unknown, or without the sensor; no power without a number", () => {
    const off = boilerView([
      state("switch.switcher_v4_d257", "off"),
      state("sensor.switcher_v4_d257_shutdown_time", "2026-12-01T19:25:00+00:00"),
      state("sensor.switcher_v4_d257_power", "unavailable"),
    ]);
    expect(off).toMatchObject({ on: false, offAt: null, power: null });
    expect(boilerView([state("switch.switcher_v4_d257", "on"), state("sensor.switcher_v4_d257_shutdown_time", "unknown")])).toMatchObject({
      on: true,
      offAt: null,
    });
    expect(boilerView([state("switch.switcher_v4_d257", "on")])).toMatchObject({ offAt: null, power: null });
    expect(boilerView([state("switch.switcher_v4_d257", "unavailable")])).toMatchObject({ on: false, available: false });
    expect(boilerView([state("switch.switcher_v4_d257", "unknown")])?.available).toBe(false);
  });
});

describe("texts", () => {
  it("says how long is left", () => {
    expect(leftText(0)).toBe("1 דק׳");
    expect(leftText(25 * 60_000)).toBe("25 דק׳");
    expect(leftText(24 * 60_000 + 1)).toBe("25 דק׳");
    expect(leftText(60 * 60_000)).toBe("1:00 שע׳");
    expect(leftText(65 * 60_000)).toBe("1:05 שע׳");
  });

  it("writes the row's line", () => {
    const b = { on: true, available: true, offAt: "2026-12-01T19:25:00.000Z" };
    expect(boilerLine(b, NOW)).toBe("נכבה ב-21:25 · עוד 25 דק׳");
    expect(boilerLine({ ...b, on: false, offAt: null }, NOW)).toBe("כבוי");
    expect(boilerLine({ ...b, offAt: null }, NOW)).toBe("דולק");
    expect(boilerLine({ ...b, offAt: "2026-12-01T18:59:00.000Z" }, NOW)).toBe("דולק");
    expect(boilerLine({ ...b, available: false }, NOW)).toBe("לא זמין");
  });

  it("shows the power only while it draws some", () => {
    const power = { id: "sensor.x_power", kind: "power" as const, value: 2950, unit: "W" };
    expect(boilerPower({ power })).toEqual(power);
    expect(boilerPower({ power: { ...power, value: 0 } })).toBeNull();
    expect(boilerPower({ power: null })).toBeNull();
  });

  it("labels the timers and checks a timer", () => {
    expect(TIMER_MINUTES.map(timerLabel)).toEqual(["30 דק׳", "45 דק׳", "60 דק׳"]);
    expect(isTimer(1)).toBe(true);
    expect(isTimer(MAX_TIMER_MINUTES)).toBe(true);
    expect(isTimer(0)).toBe(false);
    expect(isTimer(151)).toBe(false);
    expect(isTimer(2.5)).toBe(false);
    expect(isTimer("30")).toBe(false);
  });

  it("says the house joke after a timer, word for word", () => {
    expect(TIMER_TOAST).toBe("כן, שמתי טיימר...");
    expect(TIMER_TOAST_MS).toBe(5000);
  });
});
