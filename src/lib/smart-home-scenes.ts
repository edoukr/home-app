/**
 * Scenes: each one sets the FULL state of every light (off, or a brightness 1-100).
 * A scene never relies on what the previous scene left behind.
 * The app sends the per-light calls itself; Home Assistant scripts are not used.
 */
import type { Db, Doc } from "@/lib/db";
import { callService, haConfig, type FetchFn } from "@/lib/ha";
import { loadSmartHome, toCall, type Command, type SmartHomeResult } from "@/lib/smart-home";
import { LIGHTS, lightIds, type LightKey } from "@/lib/smart-home-lights";

export const SCENE_KEYS = ["bright", "dinner", "night", "off", "on"] as const;
export type SceneKey = (typeof SCENE_KEYS)[number];

/** Chip order. */
export const SCENES: readonly { key: SceneKey; name: string }[] = [
  { key: "bright", name: "אורות חזקים" },
  { key: "dinner", name: "ארוחת ערב" },
  { key: "night", name: "לילה" },
  { key: "off", name: "לכבות הכל" },
  { key: "on", name: "להדליק הכל" },
];

/**
 * Per light, in LIGHTS order (smart-home-lights.ts). 0 = off, 1-100 = on at that brightness.
 * House rules: the living room's internal light is never on; the standing lamp and the
 * entrance at most 50; the dining table at most 40.
 */
const LEVELS: Readonly<Record<SceneKey, readonly number[]>> = {
  bright: [100, 0, 50, 100, 100, 40, 100, 100, 100, 50, 100, 100, 100],
  dinner: [30, 0, 30, 30, 0, 40, 0, 0, 0, 20, 0, 0, 0],
  night: [0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 0, 10],
  off: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  on: [70, 0, 50, 70, 70, 40, 70, 70, 70, 50, 70, 70, 70],
};

/** The exact state of every light in a scene, by light key, for the PR and for tests. */
export function sceneLevels(key: SceneKey): Record<LightKey, number> {
  return Object.fromEntries(LIGHTS.map((l, i) => [l.key, LEVELS[key][i]])) as Record<LightKey, number>;
}

export function isSceneKey(value: unknown): value is SceneKey {
  return SCENE_KEYS.includes(value as SceneKey);
}

type Env = Record<string, string | undefined>;

/** One command per light in HA_LIGHTS: off, or on at its brightness. Lights not in it are skipped. */
export function sceneCommands(key: SceneKey, env: Env): Command[] {
  const ids = lightIds(env);
  return LIGHTS.flatMap((l, i): Command[] => {
    const id = ids[l.key];
    if (!id) return [];
    const level = LEVELS[key][i];
    return [level === 0 ? { kind: "light.off", entity: id } : { kind: "light.brightness", entity: id, value: level }];
  });
}

type SceneDoc = Doc & { key: SceneKey };
const LAST = "last-scene";

/** The scene that ran last (filled chip), or null. */
export async function loadLastScene(db: Db): Promise<SceneKey | null> {
  const doc = await db.repo<SceneDoc>("smart-home").get(LAST);
  return isSceneKey(doc?.key) ? doc.key : null;
}

type Options = { env?: Env; fetchFn?: FetchFn; now?: Date };

/** Run a scene: every light gets its state, then the house is read again. */
export async function runScene(db: Db, input: unknown, options: Options = {}): Promise<SmartHomeResult> {
  if (!isSceneKey(input)) return { ok: false, reason: "bad" };
  const env = options.env ?? process.env;
  const cfg = haConfig(env);
  if (!cfg) return { ok: false, reason: "off" };
  const results = await Promise.all(sceneCommands(input, env).map((cmd) => callService(cfg, toCall(cmd)!, options.fetchFn)));
  const failed = results.find((r) => !r.ok);
  if (failed && !failed.ok) return failed;
  await db.repo<SceneDoc>("smart-home").set(LAST, { key: input });
  return loadSmartHome(options);
}
