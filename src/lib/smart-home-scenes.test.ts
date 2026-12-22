import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "./db/memory";
import type { FetchFn } from "./ha";
import fixture from "./fixtures/ha-states.json";
import { isSceneKey, loadLastScene, runScene, SCENE_KEYS, sceneCall, SCENES } from "./smart-home-scenes";

const ENV = { HA_URL: "https://ha.example", HA_TOKEN: "tok" };

describe("scenes", () => {
  it("has the five chips in order", () => {
    expect(SCENES.map((s) => s.name)).toEqual(["אורות חזקים", "ארוחת ערב", "לילה", "לכבות הכל", "להדליק הכל"]);
    expect(SCENES.map((s) => s.key)).toEqual([...SCENE_KEYS]);
  });

  it("each chip runs its Home Assistant script, at once (no fade)", () => {
    expect(SCENES.map((s) => s.script)).toEqual([
      "script.bright_lights",
      "script.dinner_lights",
      "script.night_lights",
      "script.all_lights_off",
      "script.all_lights_on",
    ]);
    expect(sceneCall("dinner")).toEqual({
      domain: "script",
      service: "turn_on",
      data: { entity_id: "script.dinner_lights", variables: { minutes: 0 } },
    });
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

  it("runs one script, remembers the scene, and returns the house", async () => {
    const db = createMemoryDb();
    expect(await loadLastScene(db)).toBeNull();
    const res = await runScene(db, "night", { env: ENV, fetchFn: ok });
    expect(res.ok).toBe(true);
    const posts = vi.mocked(ok).mock.calls.filter(([, init]) => init.method === "POST");
    expect(posts).toHaveLength(1);
    expect(posts[0][0]).toBe("https://ha.example/api/services/script/turn_on");
    expect(JSON.parse(String(posts[0][1].body))).toEqual({ entity_id: "script.night_lights", variables: { minutes: 0 } });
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
