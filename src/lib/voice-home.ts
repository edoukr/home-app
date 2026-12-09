/**
 * Smart home by voice. The model gets the house as it is now (ids, Hebrew names,
 * state) and answers with commands from the same list the smart-home page uses.
 * Commands run at once (like Google Home or Alexa); the page shows what was done
 * and one "ביטול" that puts every touched device back as it was.
 */
import { callService, haConfig, type FetchFn } from "@/lib/ha";
import {
  COMMAND_KINDS,
  FANS,
  MODES,
  formatDegrees,
  toCall,
  type AcView,
  type Command,
  type CommandKind,
  type LightView,
  type SmartHomeView,
} from "@/lib/smart-home";

type Env = Record<string, string | undefined>;

export const MAX_COMMANDS = 20;

type Found =
  | { type: "light"; room: string; item: LightView }
  | { type: "ac"; room: string; item: AcView }
  | { type: "script"; name: string }
  | { type: "automation"; name: string; on: boolean };

/** Every device the voice may touch, by id. Unavailable ones are left out. */
function devices(view: SmartHomeView): Map<string, Found> {
  const map = new Map<string, Found>();
  for (const r of view.rooms) {
    for (const l of r.lights) if (l.available) map.set(l.id, { type: "light", room: r.name, item: l });
    for (const a of r.acs) if (a.available) map.set(a.id, { type: "ac", room: r.name, item: a });
  }
  for (const s of view.scripts) if (s.available) map.set(s.id, { type: "script", name: s.name });
  for (const a of view.automations) if (a.available) map.set(a.id, { type: "automation", name: a.name, on: a.on });
  return map;
}

function lightState(l: LightView): string {
  if (!l.on) return "off";
  return l.brightness !== null ? `on ${l.brightness}%` : "on";
}

function acState(a: AcView): string {
  const range = `temp ${a.min}-${a.max} step ${a.step}`;
  const modes = `modes ${a.modes.map((m) => m.value).join(",")}`;
  const fans = a.fans.length ? `; fans ${a.fans.map((f) => f.value).join(",")}` : "";
  const now = a.on ? `${a.mode} ${a.target ?? "?"}°${a.fan ? ` fan ${a.fan}` : ""}` : "off";
  return `${now} (${range}; ${modes}${fans})`;
}

/** The house in a few lines for the model: "id | room | name | state". */
export function deviceList(view: SmartHomeView): string {
  const lines: string[] = [];
  for (const [id, d] of devices(view)) {
    if (d.type === "light") lines.push(`${id} | ${d.room} | ${d.item.name} | ${lightState(d.item)}${d.item.dimmable ? " dimmable" : ""}`);
    else if (d.type === "ac") lines.push(`${id} | ${d.room} | ${d.item.name} | ${acState(d.item)}`);
    else if (d.type === "script") lines.push(`${id} | scene | ${d.name}`);
    else lines.push(`${id} | rule | ${d.name} | ${d.on ? "on" : "off"}`);
  }
  return lines.join("\n");
}

/** Added to the capture prompt when the house answers. */
export function homePrompt(view: SmartHomeView): string {
  return `
3. "home": things to do in the house now ("תכבה את האור בסלון", "תדליק את המזגן בחדר שינה על 23", "אורות לילה", "תנמיך את האור במטבח"). Each is {"kind", "entity", "value"?}:
- kind is one of: ${COMMAND_KINDS.join(", ")}.
- entity is an id from the device list below, never anything else. "האור בסלון" with no name means every light in that room. "כל האורות" off: the scene "לכבות הכל" if there is one.
- light.brightness: value 1-100 (percent). ac.temp: value in the AC's range and step; ac.mode: one of its modes; ac.fan: one of its fans. Turning an AC on with a temperature: ac.on and ac.temp. "לקרר"/"לחמם" means ac.mode cool/heat.
- script.run runs a scene. automation.on/off turns a rule on or off; automation.trigger runs it now.
- Only what was asked. If nothing is about the house, use an empty list.
Devices now (id | room | name | state):
${deviceList(view)}
Answer as JSON only, with all three lists: {"items": [], "expenses": [], "home": [{"kind": "light.off", "entity": "light.x"}]}`;
}

/** The model's commands, kept only when they are valid and touch a device in the house. */
export function parseHome(raw: unknown, view: SmartHomeView): Command[] {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const known = devices(view);
  const out: Command[] = [];
  for (const v of Array.isArray(obj.home) ? obj.home : []) {
    const c = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
    const value = typeof c.value === "string" && c.value.trim() !== "" && !Number.isNaN(Number(c.value)) ? Number(c.value) : c.value;
    const cmd: Command = { kind: c.kind as CommandKind, entity: c.entity as string, ...(value === undefined ? {} : { value: value as number | string }) };
    const d = known.get(cmd.entity);
    if (!toCall(cmd) || !d || d.type !== typeOf(cmd.kind)) continue;
    if (d.type === "ac" && !acFits(d.item, cmd)) continue;
    if (out.some((o) => o.kind === cmd.kind && o.entity === cmd.entity && o.value === cmd.value)) continue;
    out.push(cmd);
  }
  return out.slice(0, MAX_COMMANDS);
}

function typeOf(kind: CommandKind): Found["type"] {
  const d = kind.split(".")[0];
  return d === "light" || d === "ac" || d === "script" ? d : "automation";
}

function acFits(a: AcView, cmd: Command): boolean {
  if (cmd.kind === "ac.temp") return Number(cmd.value) >= a.min && Number(cmd.value) <= a.max;
  if (cmd.kind === "ac.mode") return a.modes.some((m) => m.value === cmd.value);
  if (cmd.kind === "ac.fan") return a.fans.some((f) => f.value === cmd.value);
  return true;
}

function restoreLight(l: LightView): Command[] {
  if (!l.on) return [{ kind: "light.off", entity: l.id }];
  return l.brightness !== null ? [{ kind: "light.brightness", entity: l.id, value: l.brightness }] : [{ kind: "light.on", entity: l.id }];
}

function restoreAc(a: AcView): Command[] {
  if (!a.on) return [{ kind: "ac.off", entity: a.id }];
  const out: Command[] = [{ kind: "ac.mode", entity: a.id, value: a.mode }];
  if (a.target !== null) out.push({ kind: "ac.temp", entity: a.id, value: a.target });
  if (a.fan in FANS) out.push({ kind: "ac.fan", entity: a.id, value: a.fan });
  return out;
}

/**
 * Commands that put back what these commands change, read from the house before
 * they run. A scene or a rule run now may touch any light, so every light is put back.
 */
export function undoFor(view: SmartHomeView, cmds: readonly Command[]): Command[] {
  const known = devices(view);
  const touched = new Set<string>();
  const out: Command[] = [];
  const add = (id: string) => {
    const d = known.get(id);
    if (!d || touched.has(id)) return;
    touched.add(id);
    if (d.type === "light") out.push(...restoreLight(d.item));
    if (d.type === "ac") out.push(...restoreAc(d.item));
    if (d.type === "automation") out.push({ kind: d.on ? "automation.on" : "automation.off", entity: id });
  };
  for (const c of cmds) {
    if (c.kind === "script.run" || c.kind === "automation.trigger") {
      for (const [id, d] of known) if (d.type === "light") add(id);
    } else {
      add(c.entity);
    }
  }
  return out;
}

const VERB: Record<CommandKind, (v: Command["value"]) => string> = {
  "script.run": () => "הופעל",
  "automation.trigger": () => "רץ עכשיו",
  "automation.on": () => "הכלל פעיל",
  "automation.off": () => "הכלל כבוי",
  "light.on": () => "נדלק",
  "light.off": () => "כבה",
  "light.brightness": (v) => `עוצמה ${v}%`,
  "ac.on": () => "נדלק",
  "ac.off": () => "כבה",
  "ac.temp": (v) => formatDegrees(Number(v)),
  "ac.mode": (v) => MODES[String(v)],
  "ac.fan": (v) => `מאוורר ${FANS[String(v)]}`,
};

/** One Hebrew line per command: "סלון, ליד החלון: כבה", "לילה: הופעל". */
export function homeLines(view: SmartHomeView, cmds: readonly Command[]): string[] {
  const known = devices(view);
  return cmds.map((c) => {
    const d = known.get(c.entity)!;
    const label = d.type === "light" || d.type === "ac" ? `${d.room}, ${d.item.name}` : d.name;
    return `${label}: ${VERB[c.kind](c.value)}`;
  });
}

export type HomeRun = { done: Command[]; failed: number };

/** Send the commands one by one. A failed one doesn't stop the rest. */
export async function runCommands(cmds: readonly Command[], env: Env = process.env, fetchFn: FetchFn = fetch): Promise<HomeRun> {
  const cfg = haConfig(env);
  const done: Command[] = [];
  let failed = 0;
  for (const c of cmds) {
    const res = cfg ? await callService(cfg, toCall(c)!, fetchFn) : { ok: false };
    if (res.ok) done.push(c);
    else failed += 1;
  }
  return { done, failed };
}

/** What the voice panel shows after the house part ran. */
export type HomeReply = { lines: string[]; undo: Command[]; error: string };

export const HOME_ERRORS = {
  some: "חלק מהפעולות לא הגיעו לבית",
  none: "הבית לא ענה. אפשר לנסות שוב",
} as const;

export async function runHome(view: SmartHomeView, cmds: readonly Command[], env: Env = process.env, fetchFn: FetchFn = fetch): Promise<HomeReply> {
  const { done, failed } = await runCommands(cmds, env, fetchFn);
  const error = failed === 0 ? "" : done.length === 0 ? HOME_ERRORS.none : HOME_ERRORS.some;
  return { lines: homeLines(view, done), undo: undoFor(view, done), error };
}

/** The house for the voice prompt, or undefined when Home Assistant is off, down or slow. */
export async function houseNow(
  load: () => Promise<{ ok: true; view: SmartHomeView } | { ok: false }>,
  ms = HOUSE_WAIT_MS,
): Promise<SmartHomeView | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms);
  });
  const read = load().then(
    (r) => (r.ok ? r.view : undefined),
    () => undefined,
  );
  const view = await Promise.race([read, late]);
  clearTimeout(timer);
  return view;
}

/** Groceries and expenses shouldn't wait long for a house that doesn't answer. */
export const HOUSE_WAIT_MS = 3000;
