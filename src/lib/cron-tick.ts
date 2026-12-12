// Cloud Scheduler calls /api/cron/tick every 5 minutes. GitHub's own cron drops runs,
// so the tick starts the build queue every time and the timed workflows when they are due.
import type { Db } from "@/lib/db";
import { dispatchWorkflow, type DispatchResult } from "@/lib/github-dispatch";

type Env = Record<string, string | undefined>;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const TZ = "Asia/Jerusalem";
export const QUEUE_WORKFLOW = "build-queue.yml";
export const MARKER_COLLECTION = "cron_slots";
/** A slot missed by more than this is skipped, not run at an odd hour. */
export const MAX_LATE_MINUTES = 6 * 60;

export type Slot = {
  workflow: string;
  /** Local (Asia/Jerusalem) time, 24h. */
  hour: number;
  minute: number;
  /** 0 = Sunday. Omitted: every day. */
  weekday?: number;
};

// Same local times as the GitHub crons had in winter (UTC+2).
// Not here yet: notify's hourly health (needs a workflow input) and decision-deck (#800).
export const SLOTS: Slot[] = [
  { workflow: "visual-daily.yml", hour: 6, minute: 30 },
  { workflow: "claude-qa.yml", hour: 7, minute: 0 },
  { workflow: "claude-sre.yml", hour: 7, minute: 0 },
  { workflow: "claude-product.yml", hour: 8, minute: 0, weekday: 0 },
  { workflow: "notify.yml", hour: 20, minute: 0 }, // workflow_dispatch runs the daily summary
];

const pad = (n: number) => String(n).padStart(2, "0");

const parts = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Israel wall-clock date (YYYY-MM-DD) and minutes since midnight. */
export function localNow(now: Date): { date: string; minutes: number } {
  const p = Object.fromEntries(parts.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, minutes: Number(p.hour) * 60 + Number(p.minute) };
}

const addDays = (date: string, delta: number) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + delta)).toISOString().slice(0, 10);
};

const weekdayOf = (date: string) => {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
};

export type DueSlot = { workflow: string; id: string };

/**
 * Slots whose time has passed (today or yesterday, at most MAX_LATE_MINUTES ago).
 * The id is workflow + local date + time: the key of the "already fired" marker.
 */
export function dueSlots(now: Date, slots: Slot[] = SLOTS): DueSlot[] {
  const local = localNow(now);
  const out: DueSlot[] = [];
  for (const back of [0, 1]) {
    const date = addDays(local.date, -back);
    for (const s of slots) {
      if (s.weekday !== undefined && s.weekday !== weekdayOf(date)) continue;
      const late = local.minutes + back * 1440 - (s.hour * 60 + s.minute);
      if (late < 0 || late > MAX_LATE_MINUTES) continue;
      out.push({ workflow: s.workflow, id: `${s.workflow}:${date}T${pad(s.hour)}:${pad(s.minute)}` });
    }
  }
  return out;
}

type Marker = { id: string; at: string };

export type TickResult = {
  queue: DispatchResult;
  fired: string[];
  failed: string[];
};

/** One tick: always start the queue; start each due workflow once per slot. */
export async function runTick(
  db: Db,
  now: Date = new Date(),
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
): Promise<TickResult> {
  const markers = db.repo<Marker>(MARKER_COLLECTION);
  const queue = await dispatchWorkflow(QUEUE_WORKFLOW, undefined, env, fetchFn);
  const fired: string[] = [];
  const failed: string[] = [];
  for (const slot of dueSlots(now)) {
    if (await markers.get(slot.id)) continue;
    // Mark first so a retried or overlapping tick does not fire it twice.
    await markers.set(slot.id, { at: now.toISOString() });
    const result = await dispatchWorkflow(slot.workflow, undefined, env, fetchFn);
    if (result === "ok") {
      fired.push(slot.id);
    } else {
      await markers.delete(slot.id); // the next tick tries again
      failed.push(slot.id);
    }
  }
  return { queue, fired, failed };
}
