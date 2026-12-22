/**
 * The water heater (דוד) on the smart home page: a Switcher in Home Assistant (the Switcher
 * integration, `switcher_kis`). Its switch, its power reading and when it turns itself off.
 */
import type { HaState } from "@/lib/ha";
import { measureOf, type Measure } from "@/lib/smart-home-readings";

/** A Switcher's switch: `switch.switcher_v4_d257`. */
export const BOILER_RE = /^switch\.switcher_[a-z0-9_]{1,80}$/;

/** "להדליק ל-": the timer buttons, in minutes. */
export const TIMER_MINUTES = [30, 45, 60] as const;
/** Home Assistant's Switcher timer takes 1-150 minutes. */
export const MAX_TIMER_MINUTES = 150;

export type BoilerView = {
  id: string;
  name: string;
  on: boolean;
  available: boolean;
  /** When it turns itself off (ISO), null when off or unknown. */
  offAt: string | null;
  /** What it draws now, null when Home Assistant has no number. */
  power: Measure | null;
};

const usable = (s: HaState) => s.state !== "unavailable" && s.state !== "unknown";

/** A real time, as ISO, or null. */
function timeOf(value: string): string | null {
  const t = Date.parse(value);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

/** The first Switcher in the house, with its sensors; null when Home Assistant has none. */
export function boilerView(states: readonly HaState[]): BoilerView | null {
  const s = states.find((x) => BOILER_RE.test(x.entity_id));
  if (!s) return null;
  const base = s.entity_id.slice("switch.".length);
  const sensor = (name: string) => states.find((x) => x.entity_id === `sensor.${base}_${name}`);
  const on = s.state === "on";
  const shutdown = sensor("shutdown_time");
  const power = sensor("power");
  return {
    id: s.entity_id,
    name: "דוד",
    on,
    available: usable(s),
    offAt: on && shutdown ? timeOf(shutdown.state) : null,
    power: power ? measureOf(power, "power") : null,
  };
}

const clock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "25 דק׳", "1:05 שע׳". At least a minute. */
export function leftText(ms: number): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} דק׳`;
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")} שע׳`;
}

/** The row's small line: "כבוי", "דולק", "נכבה ב-14:30 · עוד 25 דק׳", "לא זמין". */
export function boilerLine(b: Pick<BoilerView, "on" | "available" | "offAt">, now: Date): string {
  if (!b.available) return "לא זמין";
  if (!b.on) return "כבוי";
  const left = b.offAt ? Date.parse(b.offAt) - now.getTime() : NaN;
  if (!Number.isFinite(left) || left <= 0) return "דולק";
  return `נכבה ב-${clock.format(Date.parse(b.offAt!))} · עוד ${leftText(left)}`;
}

/** What the row shows at its end: the power while it draws some, else nothing. */
export function boilerPower(b: Pick<BoilerView, "power">): Measure | null {
  return b.power && b.power.value > 0 ? b.power : null;
}

/** What the page says after a timer tap: a joke of Edo and Dafna's, word for word (Edo, 2026-12-22). */
export const TIMER_TOAST = "כן, שמתי טיימר...";
/** How long it stays. */
export const TIMER_TOAST_MS = 5000;

/** "30 דק׳": a timer button. */
export function timerLabel(minutes: number): string {
  return `${minutes} דק׳`;
}

/** A timer the page may send: whole minutes, 1-150. */
export function isTimer(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_TIMER_MINUTES;
}
