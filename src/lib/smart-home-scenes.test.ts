import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "./db/memory";
import type { FetchFn } from "./ha";
import fixture from "./fixtures/ha-states.json";
import lights from "./fixtures/ha-lights.json";
import { toCall } from "./smart-home";
import { isSceneKey, loadLastScene, runScene, SCENE_KEYS, sceneCommands, sceneLevels, SCENES } from "./smart-home-scenes";

const ENV = { HA_URL: "https://ha.example", HA_TOKEN: "tok", HA_LIGHTS: JSON.stringify(lights) };
/** Test entity id back to its light key. */
const KEY_OF = Object.fromEntries(Object.entries(lights).map(([key, id]) => [id, key])) as Record<string, keyof typeof lights>;

describe("scenes", () => {
  it("has the five chips in order", () => {
    expect(SCENES.map((s) => s.name)).toEqual(["אורות חזקים", "ארוחת ערב", "לילה", "לכבות הכל", "להדליק הכל"]);
    expect(SCENES.map((s) => s.key)).toEqual([...SCENE_KEYS]);
  });

  it.each(SCENE_KEYS)("%s sets every light, never relying on the last scene", (key) => {
    const levels = sceneLevels(key);
    expect(Object.keys(levels)).toHaveLength(13);
    const commands = sceneCommands(key, ENV);
    expect(commands).toHaveLength(13);
    // Every command is one the page may send.
    for (const cmd of commands) expect(toCall(cmd)).not.toBeNull();
    // Off is an explicit off; on is an explicit brightness.
    for (const cmd of commands) {
      const level = levels[KEY_OF[cmd.entity]];
      if (level === 0) expect(cmd.kind).toBe("light.off");
      else expect(cmd).toEqual({ kind: "light.brightness", entity: cmd.entity, value: level });
    }
  });

  it("keeps the house rules in every scene", () => {
    for (const key of SCENE_KEYS) {
      const l = sceneLevels(key);
      expect(l.living_internal).toBe(0); // living internal never on
      expect(l.living_standing).toBeLessThanOrEqual(50); // standing
      expect(l.entrance).toBeLessThanOrEqual(50); // entrance
      expect(l.kitchen_dining).toBeLessThanOrEqual(40); // dining table
    }
  });

  it("the exact states", () => {
    expect(Object.values(sceneLevels("bright"))).toEqual([100, 0, 50, 100, 100, 40, 100, 100, 100, 50, 100, 100, 100]);
    expect(Object.values(sceneLevels("dinner"))).toEqual([30, 0, 30, 30, 0, 40, 0, 0, 0, 20, 0, 0, 0]);
    expect(Object.values(sceneLevels("night"))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 0, 10]);
    expect(Object.values(sceneLevels("off")).every((v) => v === 0)).toBe(true);
    expect(Object.values(sceneLevels("on"))).toEqual([70, 0, 50, 70, 70, 40, 70, 70, 70, 50, 70, 70, 70]);
  });

  it("skips lights that HA_LIGHTS does not name", () => {
    expect(sceneCommands("off", {})).toEqual([]);
    const one = { HA_LIGHTS: JSON.stringify({ stairs: "light.test_stairs" }) };
    expect(sceneCommands("night", one)).toEqual([{ kind: "light.brightness", entity: "light.test_stairs", value: 10 }]);
  });

  it("knows its keys", () => {
    expect(isSceneKey("night")).toBe(true);
    expect(isSceneKey("script.night_lights")).toBe(false);
    expect(isSceneKey(undefined)).toBe(false);
  });
});

describe("runScene", () => {
  const ok: FetchFn = vi.fn(async (url: string) =>
    url.endsWith("/api/states") ? new Response(JSON.stringify(fixture)) : new Response("[]"),
  );

  it("sends one call per light, remembers the scene, and returns the house", async () => {
    const db = createMemoryDb();
    expect(await loadLastScene(db)).toBeNull();
    const res = await runScene(db, "night", { env: ENV, fetchFn: ok });
    expect(res.ok).toBe(true);
    const posts = vi.mocked(ok).mock.calls.filter(([, init]) => init.method === "POST");
    expect(posts).toHaveLength(13);
    expect(await loadLastScene(db)).toBe("night");
  });

  it("reads process.env by default", async () => {
    vi.stubEnv("HA_URL", "");
    expect(await runScene(createMemoryDb(), "off")).toEqual({ ok: false, reason: "off" });
    vi.unstubAllEnvs();
  });

  it("an unknown scene is bad", async () => {
    expect(await runScene(createMemoryDb(), "party", { env: ENV, fetchFn: ok })).toEqual({ ok: false, reason: "bad" });
  });

  it("without Home Assistant: off", async () => {
    expect(await runScene(createMemoryDb(), "night", { env: {} })).toEqual({ ok: false, reason: "off" });
  });

  it("a failed call fails the scene and is not remembered", async () => {
    const db = createMemoryDb();
    const down: FetchFn = async () => new Response("", { status: 502 });
    expect(await runScene(db, "night", { env: ENV, fetchFn: down })).toEqual({ ok: false, reason: "down" });
    expect(await loadLastScene(db)).toBeNull();
  });

  it("ignores a stored scene that is not a scene any more", async () => {
    const db = createMemoryDb();
    await db.repo<{ id: string; key: string }>("smart-home").set("last-scene", { key: "gone" });
    expect(await loadLastScene(db)).toBeNull();
  });
});
