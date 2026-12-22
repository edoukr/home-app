/**
 * Scenes: each chip runs one Home Assistant script. The scripts are the one place the light
 * levels live: the timed automations in Home Assistant run the same scripts, so a chip and its
 * automation always light the house the same way (Edo, 2026-12-21). Each script sets the full
 * state of every light, never relying on what the previous scene left behind.
 */
import type { Db, Doc } from "@/lib/db";
import { callService, haConfig, type FetchFn, type HaCall } from "@/lib/ha";
import { loadSmartHome, type SmartHomeResult } from "@/lib/smart-home";

export const SCENE_KEYS = ["bright", "dinner", "night", "off", "on"] as const;
export type SceneKey = (typeof SCENE_KEYS)[number];

/** Chip order, and the Home Assistant script each chip runs. */
export const SCENES: readonly { key: SceneKey; name: string; script: string }[] = [
  { key: "bright", name: "אורות חזקים", script: "script.bright_lights" },
  { key: "dinner", name: "ארוחת ערב", script: "script.dinner_lights" },
  { key: "night", name: "לילה", script: "script.night_lights" },
  { key: "off", name: "לכבות הכל", script: "script.all_lights_off" },
  { key: "on", name: "להדליק הכל", script: "script.all_lights_on" },
];

export function isSceneKey(value: unknown): value is SceneKey {
  return SCENE_KEYS.includes(value as SceneKey);
}

/** The scripts take a fade length in minutes; a chip switches at once, as the app always did. */
export function sceneCall(key: SceneKey): HaCall {
  const script = SCENES.find((s) => s.key === key)!.script;
  return { domain: "script", service: "turn_on", data: { entity_id: script, variables: { minutes: 0 } } };
}

type SceneDoc = Doc & { key: SceneKey };
const LAST = "last-scene";

/** The scene that ran last (filled chip), or null. */
export async function loadLastScene(db: Db): Promise<SceneKey | null> {
  const doc = await db.repo<SceneDoc>("smart-home").get(LAST);
  return isSceneKey(doc?.key) ? doc.key : null;
}

type Options = { env?: Record<string, string | undefined>; fetchFn?: FetchFn; now?: Date };

/** Run a scene: start its Home Assistant script, then read the house again. */
export async function runScene(db: Db, input: unknown, options: Options = {}): Promise<SmartHomeResult> {
  if (!isSceneKey(input)) return { ok: false, reason: "bad" };
  const cfg = haConfig(options.env ?? process.env);
  if (!cfg) return { ok: false, reason: "off" };
  const res = await callService(cfg, sceneCall(input), options.fetchFn);
  if (!res.ok) return res;
  await db.repo<SceneDoc>("smart-home").set(LAST, { key: input });
  return loadSmartHome(options);
}
