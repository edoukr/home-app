import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { DEFAULT_SETTINGS, loadSettings, resetSettings, saveSettings, SETTINGS_ERRORS, validateSettings } from "./settings";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("validateSettings", () => {
  it("accepts whole numbers in range", () => {
    expect(validateSettings({ soonDays: "1", windowDays: "14" })).toEqual({ ok: true, value: { soonDays: 1, windowDays: 14 } });
    expect(validateSettings({ soonDays: " 14 ", windowDays: "180" })).toEqual({ ok: true, value: { soonDays: 14, windowDays: 180 } });
  });
  it("rejects out of range, decimals, text and empty", () => {
    expect(validateSettings({ soonDays: "0", windowDays: "13" })).toEqual({
      ok: false,
      errors: { soonDays: SETTINGS_ERRORS.soonDays, windowDays: SETTINGS_ERRORS.windowDays },
    });
    expect(validateSettings({ soonDays: "15", windowDays: "181" }).ok).toBe(false);
    expect(validateSettings({ soonDays: "1.5", windowDays: "abc" }).ok).toBe(false);
    expect(validateSettings({})).toEqual({
      ok: false,
      errors: { soonDays: SETTINGS_ERRORS.soonDays, windowDays: SETTINGS_ERRORS.windowDays },
    });
  });
  it("reports only the bad field", () => {
    expect(validateSettings({ soonDays: "3", windowDays: "5" })).toEqual({
      ok: false,
      errors: { windowDays: SETTINGS_ERRORS.windowDays },
    });
  });
});

describe("load / save / reset", () => {
  it("defaults when nothing is stored", async () => {
    expect(await loadSettings(getDb())).toEqual({ soonDays: 3, windowDays: 60 });
  });
  it("saves and loads", async () => {
    const db = getDb();
    expect((await saveSettings(db, { soonDays: "5", windowDays: "90" })).ok).toBe(true);
    expect(await loadSettings(db)).toEqual({ soonDays: 5, windowDays: 90 });
  });
  it.each([
    ["only the changed field is written", { soonDays: "3", windowDays: "90", baseSoonDays: "3", baseWindowDays: "60" }, { soonDays: 5, windowDays: 90 }],
    ["the other field is written when it changed", { soonDays: "7", windowDays: "60", baseSoonDays: "3", baseWindowDays: "60" }, { soonDays: 7, windowDays: 40 }],
    ["spaces around the base are ignored", { soonDays: "3", windowDays: "90", baseSoonDays: " 3 ", baseWindowDays: "60" }, { soonDays: 5, windowDays: 90 }],
    ["no base writes both", { soonDays: "3", windowDays: "90" }, { soonDays: 3, windowDays: 90 }],
  ])("stale form: %s", async (_name, input, expected) => {
    const db = getDb();
    await db.repo("settings").set("household", { soonDays: 5, windowDays: 40 });
    const res = await saveSettings(db, input);
    expect(res).toEqual({ ok: true, value: expected });
    expect(await loadSettings(db)).toEqual(expected);
  });
  it("does not save invalid input", async () => {
    const db = getDb();
    expect((await saveSettings(db, { soonDays: "99", windowDays: "90" })).ok).toBe(false);
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
  });
  it("ignores bad stored values", async () => {
    const db = getDb();
    await db.repo("settings").set("household", { soonDays: 99, windowDays: "x" });
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
    await db.repo("settings").set("household", { soonDays: 2.5, windowDays: 30 });
    expect(await loadSettings(db)).toEqual({ soonDays: 3, windowDays: 30 });
  });
  it("resets to defaults", async () => {
    const db = getDb();
    await saveSettings(db, { soonDays: "7", windowDays: "30" });
    await resetSettings(db);
    expect(await loadSettings(db)).toEqual(DEFAULT_SETTINGS);
  });
});
