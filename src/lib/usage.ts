import type { Db } from "@/lib/db";
import { EXPENSE_SOURCES, todayIso, type Expense, type ExpenseSource } from "@/lib/expenses";
import { PERIOD_SECONDS, countText, type Period } from "@/lib/monitoring";
import { SOURCES, type Source } from "@/lib/sync-log";
import { ageText, isFailure, loadRuns } from "@/lib/sync-history";
import { loadFirstNames, type User } from "@/lib/users";

export const VERTEX_COLLECTION = "vertex-calls";
/** Most days listed under the Vertex line. */
export const MAX_VERTEX_DAYS = 10;

type VertexDay = { id: string; day: string; count: number };

/** Count one Vertex (Gemini) call for today. Never throws: a counter must not break a sync. */
export async function countVertexCall(db: Db, now: Date = new Date()): Promise<void> {
  try {
    const day = todayIso(now);
    const repo = db.repo<VertexDay>(VERTEX_COLLECTION);
    const bumped = await repo.mutate(day, (d) => ({ count: d.count + 1 }));
    if (!bumped) await repo.set(day, { day, count: 1 });
  } catch {
    // Ignore.
  }
}

export const SOURCE_NAMES: Record<ExpenseSource, string> = { manual: "ידני", riseup: "רייזאפ", gmail: "מייל" };
const SYNC_NAMES: Record<Source, string> = { riseup: "רייזאפ", gmail: "מייל" };

/** ISO time the period starts. */
export function periodStart(period: Period, now: Date): string {
  return new Date(now.getTime() - PERIOD_SECONDS[period].total * 1000).toISOString();
}

export type Count = { key: string; label: string; count: number };

export type SyncLine = {
  key: Source;
  label: string;
  runs: number;
  failures: number;
  /** "לפני 20 דק׳", or "אין הצלחה בתקופה הנראית". */
  lastSuccess: string;
};

export type VertexView = { total: number; days: { day: string; count: number }[] };

export type PersonSeen = { key: string; label: string; text: string };

export type UsageView = {
  expenseTotal: number;
  bySource: Count[];
  byPerson: Count[];
  syncs: SyncLine[];
  vertex: VertexView;
  people: PersonSeen[];
};

/** Counts per key, biggest first. Zero rows are dropped. */
function rank(counts: Map<string, number>, label: (key: string) => string): Count[] {
  return [...counts]
    .filter(([, n]) => n > 0)
    .map(([key, count]) => ({ key, label: label(key), count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "he"));
}

/** The "שימוש" section, for the chosen period. */
export async function loadUsageView(db: Db, period: Period, now: Date = new Date()): Promise<UsageView> {
  const since = periodStart(period, now);

  const expenses = await db.repo<Expense>("expenses").list({ where: [{ field: "createdAt", op: ">=", value: since }] });
  const users = (await db.repo<User>("users").list()).sort((a, b) => a.id.localeCompare(b.id));
  const names = await loadFirstNames(db, [...expenses.map((e) => e.paidBy), ...users.map((u) => u.id)]);
  const sources = new Map<string, number>(EXPENSE_SOURCES.map((s) => [s, 0]));
  const persons = new Map<string, number>();
  for (const e of expenses) {
    const source = EXPENSE_SOURCES.find((s) => s === e.source) ?? "manual";
    sources.set(source, sources.get(source)! + 1);
    persons.set(e.paidBy, (persons.get(e.paidBy) ?? 0) + 1);
  }

  const runs = await loadRuns(db);
  const syncs = SOURCES.map((source): SyncLine => {
    const mine = runs.filter((r) => r.source === source);
    const inPeriod = mine.filter((r) => r.finishedAt >= since && r.result !== "off");
    const ok = mine.find((r) => r.result === "ok");
    return {
      key: source,
      label: SYNC_NAMES[source],
      runs: inPeriod.length,
      failures: inPeriod.filter((r) => isFailure(r.result)).length,
      lastSuccess: ok ? ageText(ok.finishedAt, now) : "עוד לא הצליח",
    };
  });

  const sinceDay = todayIso(new Date(since));
  const calls = (await db.repo<VertexDay>(VERTEX_COLLECTION).list({ where: [{ field: "day", op: ">=", value: sinceDay }] })).sort((a, b) =>
    b.day.localeCompare(a.day),
  );
  const vertex: VertexView = {
    total: calls.reduce((t, d) => t + d.count, 0),
    days: calls.slice(0, MAX_VERTEX_DAYS).map((d) => ({ day: d.day, count: d.count })),
  };

  const people = users.map((u): PersonSeen => ({
    key: u.id,
    label: names[u.id],
    text: u.lastSeenAt ? ageText(u.lastSeenAt, now) : "עוד לא נפתח",
  }));

  return {
    expenseTotal: expenses.length,
    bySource: rank(sources, (k) => SOURCE_NAMES[k as ExpenseSource]),
    byPerson: rank(persons, (k) => names[k]),
    syncs,
    vertex,
    people,
  };
}

/** "3 קריאות", "קריאה אחת". */
export function callsText(n: number): string {
  return n === 1 ? "קריאה אחת" : `${countText(n)} קריאות`;
}

/** "3 ריצות", "ריצה אחת". */
export function runsText(n: number): string {
  return n === 1 ? "ריצה אחת" : `${countText(n)} ריצות`;
}

/** "2 כשלים", "כשל אחד". */
export function failuresText(n: number): string {
  return n === 1 ? "כשל אחד" : `${countText(n)} כשלים`;
}
