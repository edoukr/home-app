import type { Db } from "@/lib/db";
import { formatDate, shiftDay } from "@/lib/dates";
import { weekdayOf } from "@/lib/chores";
import { todayIso, type Expense } from "@/lib/expenses";
import { USES_COLLECTION, type Use } from "@/lib/inventory-usage";
import { USAGE_COLLECTION, USAGE_MAX_READ, type UsageBatch } from "@/lib/usage-events";

/** Weeks shown, this week first. */
export const WEEKS_SHOWN = 4;

/** Sunday of the week of a YYYY-MM-DD date. */
export function weekStartOf(date: string): string {
  return shiftDay(date, -weekdayOf(date));
}

export type WeekMeasures = {
  /** Sunday, YYYY-MM-DD. */
  start: string;
  /** "שבוע מ-07/12/2026". */
  label: string;
  /** 1. App opens per person (a page load, not a page change). Every person seen in the period is listed. */
  opens: { user: string; count: number }[];
  /** 2. Expenses added this week and how many came without typing (bank or mail). */
  expenses: { total: number; auto: number; percent: number | null };
  /** 3. Adds with a time, and the median seconds from opening the add screen to saved. */
  adds: { count: number; medianMs: number | null };
  /** 4. "נגמר" on an item that was not on the list. */
  surprises: number;
};

export type MeasureInput = {
  batches: readonly UsageBatch[];
  expenses: readonly Pick<Expense, "createdAt" | "source">[];
  uses: readonly Pick<Use, "at" | "kind" | "surprise">[];
};

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/** "45 שנ׳", "1:05 דק׳", "—" when there is nothing. */
export function durationText(ms: number | null): string {
  if (ms === null) return "—";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} שנ׳`;
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")} דק׳`;
}

/** "62%", "—" when there is nothing to divide. */
export function percentText(percent: number | null): string {
  return percent === null ? "—" : `${percent}%`;
}

const weekOfMs = (ms: number) => weekStartOf(todayIso(new Date(ms)));

/** The 4 product measures for each of the last WEEKS_SHOWN weeks (Sunday to Saturday, Asia/Jerusalem), this week first. */
export function buildMeasures(input: MeasureInput, now: Date): WeekMeasures[] {
  const thisWeek = weekStartOf(todayIso(now));
  const starts = Array.from({ length: WEEKS_SHOWN }, (_, i) => shiftDay(thisWeek, -7 * i));
  const users = [...new Set(input.batches.map((b) => b.user))].sort();
  return starts.map((start) => {
    const opens = new Map<string, number>(users.map((u) => [u, 0]));
    const times: number[] = [];
    for (const batch of input.batches) {
      for (const e of batch.events) {
        if (weekOfMs(e.at) !== start) continue;
        if (e.t === "view" && e.from === "") opens.set(batch.user, opens.get(batch.user)! + 1);
        else if (e.t === "add") times.push(e.ms);
      }
    }
    const week = input.expenses.filter((e) => weekOfMs(Date.parse(e.createdAt)) === start);
    const auto = week.filter((e) => e.source === "riseup" || e.source === "gmail").length;
    return {
      start,
      label: `שבוע מ-${formatDate(start)}`,
      opens: [...opens].map(([user, count]) => ({ user, count })),
      expenses: { total: week.length, auto, percent: week.length ? Math.round((auto / week.length) * 100) : null },
      adds: { count: times.length, medianMs: median(times) },
      surprises: input.uses.filter((u) => u.kind === "out" && u.surprise === true && weekOfMs(Date.parse(u.at)) === start).length,
    };
  });
}

/** Read what the weeks need (one range filter each, no index) and build the numbers. */
export async function loadMeasures(db: Db, now: Date = new Date()): Promise<WeekMeasures[]> {
  // One day earlier than the oldest Sunday, so a time zone shift never cuts a week short.
  const oldest = shiftDay(weekStartOf(todayIso(now)), -7 * (WEEKS_SHOWN - 1) - 1);
  const since = `${oldest}T00:00:00.000Z`;
  const [batches, expenses, uses] = await Promise.all([
    db.repo<UsageBatch>(USAGE_COLLECTION).list({
      where: [{ field: "at", op: ">=", value: since }],
      orderBy: { field: "at", direction: "desc" },
      limit: USAGE_MAX_READ,
    }),
    db.repo<Expense>("expenses").list({ where: [{ field: "createdAt", op: ">=", value: since }] }),
    db.repo<Use>(USES_COLLECTION).list({ where: [{ field: "at", op: ">=", value: since }] }),
  ]);
  return buildMeasures({ batches, expenses, uses }, now);
}
