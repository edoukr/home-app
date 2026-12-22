/**
 * The smart-home page: Hebrew names for Home Assistant entities, the view the
 * page shows, and the only actions the page may send to Home Assistant.
 */
import { dateText } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import { callService, getStates, haConfig, type FetchFn, type HaCall, type HaState } from "@/lib/ha";
import { BOILER_RE, boilerView, isTimer, type BoilerView } from "@/lib/smart-home-boiler";
import { lightNames } from "@/lib/smart-home-lights";
import { internetView, roomKindOf, roomMeasures, type InternetView, type Measure } from "@/lib/smart-home-readings";

type Env = Record<string, string | undefined>;

/** Rooms in the order the page shows them. */
export const ROOMS = [
  { key: "living", name: "סלון" },
  { key: "kitchen", name: "מטבח" },
  { key: "bedroom", name: "חדר שינה" },
  { key: "office", name: "משרד" },
  { key: "workshop", name: "סדנה" },
  { key: "entrance", name: "כניסה" },
  { key: "bathroom", name: "אמבטיה" },
  { key: "small-bathroom", name: "שירותים" },
  { key: "other", name: "עוד" },
] as const;

export type RoomKey = (typeof ROOMS)[number]["key"];

type Named = { name: string; room?: RoomKey };

/**
 * Hebrew names. Home Assistant keeps its English names; anything not listed here
 * shows with its HA name (lights and ACs under "עוד").
 * Lights are not here: their entity ids carry part of each bulb's MAC address, so they
 * come from HA_LIGHTS (see smart-home-lights.ts and tableNames).
 */
export const NAMES: Readonly<Record<string, Named>> = {
  // ACs
  "climate.living_room_living_room_ac": { name: "מזגן", room: "living" },
  "climate.bedroom_bedroom_ac": { name: "מזגן", room: "bedroom" },
  "climate.office_office_ac": { name: "מזגן", room: "office" },
  // Thermometers (inside the ACs)
  "sensor.living_room_living_room_ac_indoor_temperature": { name: "סלון", room: "living" },
  "sensor.bedroom_bedroom_ac_indoor_temperature": { name: "חדר שינה", room: "bedroom" },
  "sensor.office_office_ac_indoor_temperature": { name: "משרד", room: "office" },
  "sensor.living_room_living_room_ac_outdoor_temperature": { name: "בחוץ" },
  // Scripts (scene chips run some of them, see smart-home-scenes.ts)
  "script.bright_lights": { name: "אורות חזקים" },
  "script.all_lights_on": { name: "להדליק הכל" },
  "script.evening_lights": { name: "אורות ערב" },
  "script.dinner_lights": { name: "ארוחת ערב" },
  "script.night_lights": { name: "לילה" },
  "script.restore_current_mode": { name: "אורות לפי השעה" },
  "script.all_lights_off": { name: "לכבות הכל" },
  // Automations, in list order
  "automation.lights_1_evening_90_min_before_sunset": { name: "ערב (שעה וחצי לפני השקיעה)" },
  "automation.lights_2_dinner_time_19_00": { name: "ארוחת ערב (19:00)" },
  "automation.lights_3_night_21_00": { name: "לילה (21:00)" },
  "automation.lights_4_all_off_00_00": { name: "כיבוי הכל (00:00)" },
  "automation.presence_coming_home_lights_back_on": { name: "חוזרים הביתה: האורות נדלקים" },
  "automation.presence_everyone_left_lights_off": { name: "כולם יצאו: האורות כבים" },
  "automation.rule_standing_entrance_max_50": { name: "כלל: עוצמה מרבית (עומדת וכניסה 50%, שולחן 40%)" },
  "automation.rule_always_warmest_colour": { name: "כלל: הגוון הכי חם" },
  "automation.rule_living_room_internal_never_on": { name: "כלל: הפנימית בסלון לא נדלקת" },
};


/** NAMES with the lights from HA_LIGHTS first, in table order. */
export function tableNames(): Readonly<Record<string, Named>> {
  return { ...lightNames(process.env), ...NAMES };
}

/**
 * Never shown and never called: scripts that need inputs, and automations that only
 * answer a notification button.
 */
export const HIDDEN: ReadonlySet<string> = new Set([
  "script.fade_lights",
  "automation.presence_undo_notification_button",
  "automation.presence_turn_off_notification_button",
]);

export const MODES: Readonly<Record<string, string>> = {
  cool: "קירור",
  heat: "חימום",
  auto: "אוטומטי",
  dry: "ייבוש",
  fan_only: "מאוורר",
};

export const FANS: Readonly<Record<string, string>> = {
  auto: "אוטומטי",
  silent: "שקט",
  low: "נמוך",
  medium: "בינוני",
  high: "גבוה",
  full: "מלא",
};

export type Option = { value: string; label: string };

export type LightView = {
  id: string;
  name: string;
  on: boolean;
  /** 1-100, null when off or not dimmable. */
  brightness: number | null;
  dimmable: boolean;
  available: boolean;
};

export type AcView = {
  id: string;
  name: string;
  on: boolean;
  /** The running mode ("cool"), "" when off. */
  mode: string;
  target: number | null;
  min: number;
  max: number;
  step: number;
  modes: Option[];
  fan: string;
  fans: Option[];
  available: boolean;
};

/** `measures`: what the room measures (temperature, humidity, power), in that order. */
export type RoomView = { key: RoomKey; name: string; lights: LightView[]; acs: AcView[]; measures: Measure[] };
export type ScriptView = { id: string; name: string; running: boolean; available: boolean };
export type AutomationView = { id: string; name: string; on: boolean; last: string; available: boolean };
export type Reading = { id: string; name: string; value: string };

export type SmartHomeView = {
  temperatures: Reading[];
  scripts: ScriptView[];
  automations: AutomationView[];
  rooms: RoomView[];
  lightsOn: number;
  /** Speed test readings; null when Home Assistant has none. */
  internet: InternetView | null;
  /** The water heater (a Switcher); null when Home Assistant has none. */
  boiler: BoilerView | null;
};

const degrees = new Intl.NumberFormat("he-IL", { maximumFractionDigits: 1 });

/** "17°", "16.5°". */
export function formatDegrees(value: number): string {
  return `${degrees.format(value)}°`;
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "היום 19:00", "אתמול 21:00", "03/12/2026 19:00"; "עוד לא רץ" when never. */
export function lastRunText(iso: unknown, now: Date): string {
  const when = typeof iso === "string" ? new Date(iso) : null;
  if (!when || Number.isNaN(when.getTime())) return "עוד לא רץ";
  return `${dateText(todayIso(when), todayIso(now))} ${clock.format(when)}`;
}

export function num(value: unknown): number | null {
  const n = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof n === "number" && Number.isFinite(n) ? n : null;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

/** The Hebrew name, or Home Assistant's own. */
export function nameOf(s: HaState): string {
  const friendly = s.attributes.friendly_name;
  return tableNames()[s.entity_id]?.name ?? (typeof friendly === "string" && friendly ? friendly : s.entity_id);
}

export function roomOf(id: string): RoomKey {
  return tableNames()[id]?.room ?? "other";
}

/** Listed entities first, in table order; the rest after, by name. */
function byTable<T extends { id: string; name: string }>(items: T[]): T[] {
  const order = Object.keys(tableNames());
  const rank = (id: string) => {
    const i = order.indexOf(id);
    return i === -1 ? order.length : i;
  };
  return [...items].sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name, "he"));
}

/** Raw states in table order (listed first), the rest by entity id. */
function byTableState(states: HaState[]): HaState[] {
  return byTable(states.map((s) => ({ id: s.entity_id, name: s.entity_id, s }))).map((x) => x.s);
}

export const usable = (s: HaState) => s.state !== "unavailable" && s.state !== "unknown";

function light(s: HaState): LightView {
  const modes = strings(s.attributes.supported_color_modes);
  const dimmable = modes.some((m) => m !== "onoff");
  const raw = num(s.attributes.brightness);
  const on = s.state === "on";
  return {
    id: s.entity_id,
    name: nameOf(s),
    on,
    brightness: on && dimmable && raw !== null ? Math.max(1, Math.round((raw / 255) * 100)) : null,
    dimmable,
    available: usable(s),
  };
}

function options(values: string[], labels: Readonly<Record<string, string>>): Option[] {
  return values.filter((v) => v !== "off").map((v) => ({ value: v, label: labels[v] ?? v }));
}

function ac(s: HaState): AcView {
  const on = usable(s) && s.state !== "off";
  return {
    id: s.entity_id,
    name: nameOf(s),
    on,
    mode: on ? s.state : "",
    target: num(s.attributes.temperature),
    min: num(s.attributes.min_temp) ?? 16,
    max: num(s.attributes.max_temp) ?? 30,
    step: num(s.attributes.target_temp_step) ?? 1,
    modes: options(strings(s.attributes.hvac_modes), MODES),
    fan: typeof s.attributes.fan_mode === "string" ? s.attributes.fan_mode : "",
    fans: options(strings(s.attributes.fan_modes), FANS),
    available: usable(s),
  };
}

export function buildView(states: readonly HaState[], now: Date): SmartHomeView {
  const shown = states.filter((s) => !HIDDEN.has(s.entity_id));
  const domain = (d: string) => shown.filter((s) => s.entity_id.startsWith(`${d}.`));

  const lights = domain("light").map(light);
  const climates = domain("climate");
  const acs = climates.map(ac);
  // A room sensor belongs to the room the table gives it, or to the room of the AC it is part of
  // ("sensor.bedroom_bedroom_ac_indoor_humidity" is the bedroom AC's).
  const sensorRoom = (id: string): RoomKey | null => {
    const room = tableNames()[id]?.room;
    if (room) return room;
    const owner = climates.find((c) => id.startsWith(`sensor.${c.entity_id.slice("climate.".length)}_`));
    return owner ? roomOf(owner.entity_id) : null;
  };
  const roomSensors = byTableState(domain("sensor").filter((s) => roomKindOf(s) !== null));
  const rooms = ROOMS.map(({ key, name }) => ({
    key,
    name,
    lights: byTable(lights.filter((l) => roomOf(l.id) === key)),
    acs: byTable(acs.filter((a) => roomOf(a.id) === key)),
    measures: roomMeasures(
      roomSensors.filter((s) => sensorRoom(s.entity_id) === key),
      byTableState(climates.filter((c) => roomOf(c.entity_id) === key)),
    ),
  })).filter((r) => r.lights.length > 0 || r.acs.length > 0 || r.measures.length > 0);

  // Only the listed thermometers: HA has dozens of other sensors.
  const temperatures = byTable(
    domain("sensor")
      .filter((s) => tableNames()[s.entity_id] && num(s.state) !== null)
      .map((s) => ({ id: s.entity_id, name: nameOf(s), value: formatDegrees(num(s.state)!) })),
  );

  const scripts = byTable(
    domain("script").map((s) => ({ id: s.entity_id, name: nameOf(s), running: s.state === "on", available: usable(s) })),
  );
  const automations = byTable(
    domain("automation").map((s) => ({
      id: s.entity_id,
      name: nameOf(s),
      on: s.state === "on",
      last: lastRunText(s.attributes.last_triggered, now),
      available: usable(s),
    })),
  );

  return {
    temperatures,
    scripts,
    automations,
    rooms,
    lightsOn: lights.filter((l) => l.on).length,
    internet: internetView(shown),
    boiler: boilerView(shown),
  };
}

/** "3 אורות דולקים", "אור אחד דולק", "כל האורות כבויים". */
export function lightsOnText(count: number): string {
  if (count === 0) return "כל האורות כבויים";
  if (count === 1) return "אור אחד דולק";
  return `${count} אורות דולקים`;
}

/** The plan's live line: lights, ACs and the water heater that are on. "הכול כבוי", "מכשיר אחד פועל", "2 מכשירים פועלים". */
export function devicesOnText(view: Pick<SmartHomeView, "rooms"> & { boiler?: Pick<BoilerView, "on"> | null }): string {
  const rooms = view.rooms.reduce((n, r) => n + r.lights.filter((l) => l.on).length + r.acs.filter((a) => a.on).length, 0);
  const count = rooms + (view.boiler?.on ? 1 : 0);
  if (count === 0) return "הכול כבוי";
  if (count === 1) return "מכשיר אחד פועל";
  return `${count} מכשירים פועלים`;
}

// ---------- What is on, and rooms ----------

export type OnNowItem = {
  id: string;
  kind: "light" | "ac";
  name: string;
  room: string;
  /** "50%", "דולק", "קירור 24°". */
  detail: string;
};

/**
 * Every light and AC that is on, in room order. `keep` lists devices to show anyway
 * (a tap on them is still on its way, so its status line stays until it is done).
 */
export function onNowItems(view: Pick<SmartHomeView, "rooms">, keep: ReadonlySet<string> = new Set()): OnNowItem[] {
  const items: OnNowItem[] = [];
  for (const r of view.rooms) {
    for (const l of r.lights) {
      if (!l.on && !keep.has(l.id)) continue;
      items.push({ id: l.id, kind: "light", name: l.name, room: r.name, detail: l.on ? (l.brightness ? `${l.brightness}%` : "דולק") : "כבוי" });
    }
    for (const a of r.acs) {
      if (!a.on && !keep.has(a.id)) continue;
      const mode = a.modes.find((m) => m.value === a.mode)?.label;
      const parts = a.on ? [mode, a.target === null ? null : formatDegrees(a.target)].filter(Boolean) : ["כבוי"];
      items.push({ id: a.id, kind: "ac", name: a.name, room: r.name, detail: parts.join(" ") || "דולק" });
    }
  }
  return items;
}

/** "מזגן, 3 אורות", "אור אחד", "2 מזגנים, אור אחד". */
export function roomSummary(room: Pick<RoomView, "lights" | "acs">): string {
  const acs = room.acs.length;
  const lights = room.lights.length;
  const parts: string[] = [];
  if (acs === 1) parts.push("מזגן");
  else if (acs > 1) parts.push(`${acs} מזגנים`);
  if (lights === 1) parts.push("אור אחד");
  else if (lights > 1) parts.push(`${lights} אורות`);
  return parts.join(", ");
}

const kindOf = (item: Pick<OnNowItem, "kind">, on: boolean) => `${item.kind}.${on ? "on" : "off"}` as Command["kind"];

/** The calls that turn off everything in the list. */
export function turnAllOffCommands(items: readonly Pick<OnNowItem, "id" | "kind">[]): Command[] {
  return items.map((i) => ({ kind: kindOf(i, false), entity: i.id }));
}

/** The calls that put them back on. */
export function turnBackOnCommands(items: readonly Pick<OnNowItem, "id" | "kind">[]): Command[] {
  return items.map((i) => ({ kind: kindOf(i, true), entity: i.id }));
}

/** "כובה מכשיר אחד", "כובו 3 מכשירים". */
export function turnedOffText(count: number): string {
  return count === 1 ? "כובה מכשיר אחד" : `כובו ${count} מכשירים`;
}

/** How long "ביטול" stays after "לכבות הכול". */
export const UNDO_MS = 10_000;

// ---------- Actions ----------

export const COMMAND_KINDS = [
  "script.run",
  "automation.trigger",
  "automation.on",
  "automation.off",
  "light.on",
  "light.off",
  "light.brightness",
  "ac.on",
  "ac.off",
  "ac.temp",
  "ac.mode",
  "ac.fan",
  "boiler.timer",
  "boiler.off",
] as const;

export type CommandKind = (typeof COMMAND_KINDS)[number];
export type Command = { kind: CommandKind; entity: string; value?: number | string };

const DOMAIN: Record<string, string> = { script: "script", automation: "automation", light: "light", ac: "climate", boiler: "switch" };

/**
 * Turn what the page sent into one Home Assistant call. Anything else is null:
 * the page can never call a service or touch an entity outside this list.
 */
export function toCall(input: unknown): HaCall | null {
  const cmd = input as Partial<Command> | null;
  if (!cmd || typeof cmd !== "object" || !COMMAND_KINDS.includes(cmd.kind as CommandKind)) return null;
  const kind = cmd.kind as CommandKind;
  const domain = DOMAIN[kind.split(".")[0]];
  const entity = cmd.entity;
  if (typeof entity !== "string" || !new RegExp(`^${domain}\\.[a-z0-9_]{1,100}$`).test(entity) || HIDDEN.has(entity)) {
    return null;
  }
  // The only switch the page touches is the water heater.
  if (domain === "switch" && !BOILER_RE.test(entity)) return null;
  const at = (service: string, data: Record<string, unknown> = {}): HaCall => ({
    domain,
    service,
    data: { entity_id: entity, ...data },
  });
  const value = cmd.value;

  switch (kind) {
    case "script.run":
      return at("turn_on");
    case "automation.trigger":
      return at("trigger");
    case "automation.on":
    case "light.on":
    case "ac.on":
      return at("turn_on");
    case "automation.off":
    case "light.off":
    case "ac.off":
    case "boiler.off":
      return at("turn_off");
    case "boiler.timer":
      // The Switcher's own timer: it turns itself off, also when the app is closed.
      return isTimer(value)
        ? { domain: "switcher_kis", service: "turn_on_with_timer", data: { entity_id: entity, timer_minutes: value } }
        : null;
    case "light.brightness":
      return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= 100
        ? at("turn_on", { brightness_pct: value })
        : null;
    case "ac.temp":
      return typeof value === "number" && value >= 10 && value <= 35 && Number.isInteger(value * 2)
        ? at("set_temperature", { temperature: value })
        : null;
    case "ac.mode":
      return typeof value === "string" && value in MODES ? at("set_hvac_mode", { hvac_mode: value }) : null;
    case "ac.fan":
      return typeof value === "string" && value in FANS ? at("set_fan_mode", { fan_mode: value }) : null;
  }
}

/** What the page shows right after a tap, before Home Assistant answers. */
export function applyCommand(view: SmartHomeView, cmd: Command): SmartHomeView {
  const rooms = view.rooms.map((r) => ({
    ...r,
    lights: r.lights.map((l): LightView => {
      if (l.id !== cmd.entity) return l;
      if (cmd.kind === "light.on") return { ...l, on: true, brightness: l.dimmable ? (l.brightness ?? 100) : null };
      if (cmd.kind === "light.off") return { ...l, on: false, brightness: null };
      if (cmd.kind === "light.brightness") return { ...l, on: true, brightness: Number(cmd.value) };
      return l;
    }),
    acs: r.acs.map((a): AcView => {
      if (a.id !== cmd.entity) return a;
      if (cmd.kind === "ac.on") return { ...a, on: true };
      if (cmd.kind === "ac.off") return { ...a, on: false, mode: "" };
      if (cmd.kind === "ac.temp") return { ...a, target: Number(cmd.value) };
      if (cmd.kind === "ac.mode") return { ...a, on: true, mode: String(cmd.value) };
      if (cmd.kind === "ac.fan") return { ...a, fan: String(cmd.value) };
      return a;
    }),
  }));
  const scripts = view.scripts.map((s) => (s.id === cmd.entity && cmd.kind === "script.run" ? { ...s, running: true } : s));
  const automations = view.automations.map((a) => {
    if (a.id !== cmd.entity) return a;
    if (cmd.kind === "automation.on") return { ...a, on: true };
    if (cmd.kind === "automation.off") return { ...a, on: false };
    return a;
  });
  const lightsOn = rooms.reduce((n, r) => n + r.lights.filter((l) => l.on).length, 0);
  return { ...view, rooms, scripts, automations, lightsOn, boiler: applyBoiler(view.boiler, cmd) };
}

/** The water heater right after a tap: on until the timer's end, or off. */
function applyBoiler(boiler: BoilerView | null, cmd: Command): BoilerView | null {
  if (!boiler || boiler.id !== cmd.entity) return boiler;
  if (cmd.kind === "boiler.timer") {
    return { ...boiler, on: true, offAt: new Date(Date.now() + Number(cmd.value) * 60_000).toISOString() };
  }
  if (cmd.kind === "boiler.off") return { ...boiler, on: false, offAt: null };
  return boiler;
}

/** The next target temperature, one step up or down, kept inside the AC's range. */
export function stepTemperature(a: Pick<AcView, "target" | "min" | "max" | "step">, direction: 1 | -1): number {
  const from = a.target ?? Math.round((a.min + a.max) / 2);
  const next = Math.round((from + direction * a.step) * 2) / 2;
  return Math.min(a.max, Math.max(a.min, next));
}

// ---------- Loading ----------

/** "session": the person's own login ran out (not Home Assistant's token). */
export type Failure = "off" | "auth" | "down" | "bad" | "session";
export type SmartHomeResult = { ok: true; view: SmartHomeView } | { ok: false; reason: Failure };

type Options = { env?: Env; fetchFn?: FetchFn; now?: Date };

export async function loadSmartHome({ env = process.env, fetchFn = fetch, now = new Date() }: Options = {}): Promise<SmartHomeResult> {
  const cfg = haConfig(env);
  if (!cfg) return { ok: false, reason: "off" };
  const res = await getStates(cfg, fetchFn);
  return res.ok ? { ok: true, view: buildView(res.states, now) } : res;
}

/** Send one action, then read the house again. */
export async function runSmartHome(input: unknown, options: Options = {}): Promise<SmartHomeResult> {
  const call = toCall(input);
  if (!call) return { ok: false, reason: "bad" };
  const cfg = haConfig(options.env ?? process.env);
  if (!cfg) return { ok: false, reason: "off" };
  const res = await callService(cfg, call, options.fetchFn);
  return res.ok ? loadSmartHome(options) : res;
}

export const FAILURE_TEXT: Readonly<Record<Failure, { title: string; hint: string }>> = {
  off: { title: "הבית החכם עוד לא מחובר", hint: "צריך להוסיף את הטוקן של Home Assistant." },
  auth: { title: "Home Assistant לא מקבל את הטוקן", hint: "צריך טוקן חדש של Home Assistant." },
  down: { title: "אין חיבור לבית כרגע", hint: "Home Assistant לא עונה. נסו שוב עוד מעט." },
  bad: { title: "הפעולה לא מוכרת", hint: "רעננו את הדף ונסו שוב." },
  session: { title: "צריך להתחבר מחדש", hint: "רעננו את הדף." },
};

// ---------- Status of a tap ----------

/** How long a device has to show a change before the page says it did not answer. */
export const CONFIRM_MS = 8000;
/** How often the page reads the house while it waits for a device. */
export const CONFIRM_POLL_MS = 1000;
/** How long "בוצע" stays on the row. */
export const DONE_MS = 2500;

/**
 * Does the house, as Home Assistant reports it, show this command done?
 * Scripts and "run now" leave no state to compare: Home Assistant taking the call is the answer.
 * An entity that is gone counts as done (nothing left to wait for).
 */
export function isApplied(view: SmartHomeView, cmd: Command): boolean {
  if (cmd.kind === "script.run" || cmd.kind === "automation.trigger") return true;
  const light = view.rooms.flatMap((r) => r.lights).find((l) => l.id === cmd.entity);
  if (light) {
    if (cmd.kind === "light.on") return light.on;
    if (cmd.kind === "light.off") return !light.on;
    // Home Assistant keeps brightness in 255 steps: a percent may come back one or two off.
    return light.on && light.brightness !== null && Math.abs(light.brightness - Number(cmd.value)) <= 2;
  }
  const ac = view.rooms.flatMap((r) => r.acs).find((a) => a.id === cmd.entity);
  if (ac) {
    if (cmd.kind === "ac.on") return ac.on;
    if (cmd.kind === "ac.off") return !ac.on;
    if (cmd.kind === "ac.temp") return ac.target === Number(cmd.value);
    if (cmd.kind === "ac.mode") return ac.mode === cmd.value;
    return ac.fan === cmd.value;
  }
  const automation = view.automations.find((a) => a.id === cmd.entity);
  if (automation) return cmd.kind === "automation.on" ? automation.on : !automation.on;
  if (view.boiler?.id === cmd.entity) return cmd.kind === "boiler.timer" ? view.boiler.on : !view.boiler.on;
  return true;
}

/** Where a tap is: sent, waiting for the device, done, or failed (with why). */
export type TapPhase = "sending" | "waiting" | "done" | "failed";
export type TapFailure = Failure | "timeout";
export type Tap = { cmd: Command; phase: TapPhase; reason?: TapFailure };

/** The house as the server says, with taps still on their way shown as asked (no jump back). */
export function withTaps(view: SmartHomeView, taps: readonly Tap[]): SmartHomeView {
  return taps.filter((t) => t.phase === "sending" || t.phase === "waiting").reduce((v, t) => applyCommand(v, t.cmd), view);
}

/** The short line on the row while a tap is on its way, or after it. */
export function tapText(tap: Tap): string {
  if (tap.phase === "sending") return "שולח…";
  if (tap.phase === "waiting") return "מחכה למכשיר…";
  if (tap.phase === "done") return tap.cmd.kind === "script.run" || tap.cmd.kind === "automation.trigger" ? "הופעל ✓" : "בוצע ✓";
  // Why it did not go is in the page's error line.
  return tap.reason === "timeout" ? "לא הגיב" : "לא נשלח";
}
