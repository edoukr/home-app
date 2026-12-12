/**
 * Scenes: each one sets the FULL state of every light (off, or a brightness 1-100).
 * A scene never relies on what the previous scene left behind.
 * The app sends the per-light calls itself; Home Assistant scripts are not used.
 */
import type { Db, Doc } from "@/lib/db";
import { callService, haConfig, type FetchFn } from "@/lib/ha";
import { loadSmartHome, toCall, type Command, type SmartHomeResult } from "@/lib/smart-home";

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

/** Light ids in a fixed order. */
const LIGHTS = [
  "light.wiz_tunable_white_5cf14a", // living: window
  "light.wiz_tunable_white_5b4ca4", // living: internal (house rule: never on)
  "light.wiz_dimmable_white_5a76d2", // living: standing lamp (house rule: at most 50)
  "light.wiz_tunable_white_5b299e", // kitchen: window
  "light.wiz_tunable_white_6fd8d2", // kitchen: internal
  "light.wiz_tunable_white_2b87a0", // kitchen: dining table (house rule: at most 40)
  "light.wiz_tunable_white_5b2620", // bedroom
  "light.wiz_tunable_white_2677e2", // office
  "light.workshop_wiz_tunable_white_2b85fc", // workshop
  "light.wiz_tunable_white_5b1382", // entrance (house rule: at most 50)
  "light.wiz_tunable_white_800e72", // stairs
  "light.wiz_tunable_white_2673a0", // bathroom
  "light.wiz_dimmable_white_5a70a0", // small bathroom
] as const;

/** Per light, in LIGHTS order. 0 = off, 1-100 = on at that brightness. */
const LEVELS: Readonly<Record<SceneKey, readonly number[]>> = {
  bright: [100, 0, 50, 100, 100, 40, 100, 100, 100, 50, 100, 100, 100],
  dinner: [30, 0, 30, 30, 0, 40, 0, 0, 0, 20, 0, 0, 0],
  night: [0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 10, 0, 10],
  off: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  on: [70, 0, 50, 70, 70, 40, 70, 70, 70, 50, 70, 70, 70],
};

/** The exact state of every light in a scene, for the PR and for tests. */
export function sceneLevels(key: SceneKey): Record<string, number> {
  return Object.fromEntries(LIGHTS.map((id, i) => [id, LEVELS[key][i]]));
}

export function isSceneKey(value: unknown): value is SceneKey {
  return SCENE_KEYS.includes(value as SceneKey);
}

/** One command per light: off, or on at its brightness. */
export function sceneCommands(key: SceneKey): Command[] {
  return LIGHTS.map((id, i): Command => {
    const level = LEVELS[key][i];
    return level === 0 ? { kind: "light.off", entity: id } : { kind: "light.brightness", entity: id, value: level };
  });
}

type SceneDoc = Doc & { key: SceneKey };
const LAST = "last-scene";

/** The scene that ran last (filled chip), or null. */
export async function loadLastScene(db: Db): Promise<SceneKey | null> {
  const doc = await db.repo<SceneDoc>("smart-home").get(LAST);
  return isSceneKey(doc?.key) ? doc.key : null;
}

type Options = { env?: Record<string, string | undefined>; fetchFn?: FetchFn; now?: Date };

/** Run a scene: every light gets its state, then the house is read again. */
export async function runScene(db: Db, input: unknown, options: Options = {}): Promise<SmartHomeResult> {
  if (!isSceneKey(input)) return { ok: false, reason: "bad" };
  const cfg = haConfig(options.env ?? process.env);
  if (!cfg) return { ok: false, reason: "off" };
  const results = await Promise.all(sceneCommands(input).map((cmd) => callService(cfg, toCall(cmd)!, options.fetchFn)));
  const failed = results.find((r) => !r.ok);
  if (failed && !failed.ok) return failed;
  await db.repo<SceneDoc>("smart-home").set(LAST, { key: input });
  return loadSmartHome(options);
}
