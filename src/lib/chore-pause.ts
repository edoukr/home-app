import { formatDate, shiftDay } from "@/lib/dates";
import type { Db, Doc } from "@/lib/db";
import { clock, dayOf, META, pauseShift, type Chore, type Pause } from "@/lib/chores";
import { parseDisplayDate } from "@/lib/projects";

const PAUSE_ID = "pause";
/** A pause is at most a year. */
export const MAX_PAUSE_DAYS = 365;

type PauseDoc = Pause & Doc;
const metaRepo = (db: Db) => db.repo<PauseDoc>(META);

export type PauseField = "from" | "to";
export type PauseErrors = Partial<Record<PauseField, string>>;
export type PauseResult = { ok: true; pause: Pause } | { ok: false; errors: PauseErrors };

export const PAUSE_ERRORS = {
  from: "כותבים תאריך כמו 11/12/2026",
  to: "כותבים תאריך כמו 18/12/2026",
  past: "יום החזרה כבר עבר",
  order: "יום החזרה לפני תחילת ההפסקה",
  long: "הפסקה של עד שנה",
} as const;

/** Both days typed as DD/MM/YYYY (also 18122026, 181226, 18/12). A start in the past starts today. */
export function validatePause(input: { from?: string; to?: string }, today: string): PauseResult {
  const errors: PauseErrors = {};
  const from = parseDisplayDate(input.from ?? "", today);
  const to = parseDisplayDate(input.to ?? "", today);
  if (!from) errors.from = PAUSE_ERRORS.from;
  if (!to) errors.to = PAUSE_ERRORS.to;
  if (!from || !to) return { ok: false, errors };
  const start = from < today ? today : from;
  if (to < today) errors.to = PAUSE_ERRORS.past;
  else if (to < start) errors.to = PAUSE_ERRORS.order;
  else if (to > shiftDay(start, MAX_PAUSE_DAYS)) errors.to = PAUSE_ERRORS.long;
  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, pause: { from: start, to } };
}

/** On now: the clocks stand still and nothing is suggested. */
export function isPaused(pause: Pause | undefined, today: string): boolean {
  return !!pause && pause.from <= today && today <= pause.to;
}

/** "הפסקה עד 18/12/2026", or when it has not started yet "הפסקה מ-11/12/2026 עד 18/12/2026". */
export function pauseText(pause: Pause, today: string): string {
  return pause.from <= today ? `הפסקה עד ${formatDate(pause.to)}` : `הפסקה מ-${formatDate(pause.from)} עד ${formatDate(pause.to)}`;
}

/** The end button: cancelling a trip that has not started is not "we're back". */
export function pauseEndLabel(pause: Pause, today: string): string {
  return pause.from > today ? "ביטול ההפסקה" : "חזרנו, מסיימים את ההפסקה";
}

/** Chores done before the pause (or during it) are due later by the days the pause covered. Then the pause is gone. */
async function settle(db: Db, pause: Pause): Promise<void> {
  const chores = await db.repo<Chore>("chores").list();
  await Promise.all(
    chores.map((c) =>
      db.repo<Chore>("chores").mutate(c.id, (now) => {
        if (now.lastDoneAt === null) return undefined;
        const shift = pauseShift(now.lastDoneAt, pause);
        return shift > 0 ? { lastDoneAt: now.lastDoneAt + shift } : undefined;
      }),
    ),
  );
  await metaRepo(db).delete(PAUSE_ID);
}

/** The pause that is on or coming. A pause that is over is settled first (the chore clocks catch up). */
export async function loadPause(db: Db, now: number = clock()): Promise<Pause | undefined> {
  const doc = await metaRepo(db).get(PAUSE_ID);
  if (!doc) return undefined;
  if (doc.to < dayOf(now)) {
    await settle(db, { from: doc.from, to: doc.to });
    return undefined;
  }
  return { from: doc.from, to: doc.to };
}

/** Start a pause, or change the one that is set. */
export async function savePause(db: Db, input: { from?: string; to?: string }, now: number = clock()): Promise<PauseResult> {
  const result = validatePause(input, dayOf(now));
  if (!result.ok) return result;
  await loadPause(db, now);
  await metaRepo(db).set(PAUSE_ID, result.pause);
  return result;
}

/** "חזרנו": the pause ends today. The days already away still stop the clocks. */
export async function endPause(db: Db, now: number = clock()): Promise<void> {
  const doc = await metaRepo(db).get(PAUSE_ID);
  if (!doc) return;
  const today = dayOf(now);
  if (doc.from >= today) return metaRepo(db).delete(PAUSE_ID);
  await settle(db, { from: doc.from, to: shiftDay(today, -1) });
}
