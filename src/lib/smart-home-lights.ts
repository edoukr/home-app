/**
 * The house's lights, by our own key. Home Assistant's entity ids for them carry part of
 * each bulb's MAC address, so they are not in the repo. They come from HA_LIGHTS
 * (Secret Manager): a JSON object of key to entity id, e.g. {"living_window": "light.abc"}.
 * A light missing from HA_LIGHTS shows with its HA name under "עוד". Scenes are Home Assistant
 * scripts (smart-home-scenes.ts), so they do not use these ids.
 */
import type { RoomKey } from "@/lib/smart-home";

type Env = Record<string, string | undefined>;

/** In the order rooms list them. */
export const LIGHTS = [
  { key: "living_window", name: "ליד החלון", room: "living" },
  { key: "living_internal", name: "פנימית", room: "living" },
  { key: "living_standing", name: "מנורה עומדת", room: "living" },
  { key: "kitchen_window", name: "ליד החלון", room: "kitchen" },
  { key: "kitchen_internal", name: "פנימית", room: "kitchen" },
  { key: "kitchen_dining", name: "שולחן האוכל", room: "kitchen" },
  { key: "bedroom_ceiling", name: "תקרה", room: "bedroom" },
  { key: "office_ceiling", name: "תקרה", room: "office" },
  { key: "workshop_ceiling", name: "תקרה", room: "workshop" },
  { key: "entrance", name: "כניסה", room: "entrance" },
  { key: "stairs", name: "מדרגות", room: "entrance" },
  { key: "bathroom_ceiling", name: "תקרה", room: "bathroom" },
  { key: "small_bathroom_ceiling", name: "תקרה", room: "small-bathroom" },
] as const satisfies readonly { key: string; name: string; room: RoomKey }[];

export type LightKey = (typeof LIGHTS)[number]["key"];

const ENTITY = /^light\.[a-z0-9_]{1,100}$/;

/** Key to Home Assistant entity id. Bad JSON, unknown keys and bad ids are dropped. */
export function lightIds(env: Env): Partial<Record<LightKey, string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(env.HA_LIGHTS ?? "");
  } catch {
    return {};
  }
  if (!parsed || typeof parsed !== "object") return {};
  const map = parsed as Record<string, unknown>;
  const ids: Partial<Record<LightKey, string>> = {};
  for (const { key } of LIGHTS) {
    const id = map[key];
    if (typeof id === "string" && ENTITY.test(id)) ids[key] = id;
  }
  return ids;
}

/** Hebrew name and room per configured light entity id, in LIGHTS order. */
export function lightNames(env: Env): Record<string, { name: string; room: RoomKey }> {
  const ids = lightIds(env);
  const names: Record<string, { name: string; room: RoomKey }> = {};
  for (const { key, name, room } of LIGHTS) {
    const id = ids[key];
    if (id) names[id] = { name, room };
  }
  return names;
}
