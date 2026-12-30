import type { Db } from "@/lib/db";
import { formatShekel, monthOf, shiftMonth } from "@/lib/expense-month";
import { CATEGORIES, type Expense } from "@/lib/expenses";

export const PERIODS = ["3", "6", "12", "year"] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = "6";
export const PERIOD_LABELS: Record<Period, string> = {
  "3": "3 חודשים",
  "6": "6 חודשים",
  "12": "12 חודשים",
  year: "השנה",
};

/** The chip shows only when the month is at least this far (in percent) from the average. */
const CHIP_MIN_PERCENT = 10;
const SPARK_WIDTH = 60;
const SPARK_HEIGHT = 20;

export function parsePeriod(raw: string | undefined): Period {
  return PERIODS.find((p) => p === raw) ?? DEFAULT_PERIOD;
}

/** The months of a period, oldest first, ending with `thisMonth`. "year" starts in January. */
export function periodMonths(period: Period, thisMonth: string): string[] {
  const count = period === "year" ? Number(thisMonth.slice(5)) : Number(period);
  return Array.from({ length: count }, (_, i) => shiftMonth(thisMonth, i - count + 1));
}

/** The months to compare with, same length ("year" compares with the same months last year). */
export function previousMonths(period: Period, months: string[]): string[] {
  return months.map((m) => shiftMonth(m, period === "year" ? -12 : -months.length));
}

/** What the trends screen needs from an expense (small, so it can go to the browser). */
export type TrendExpense = Pick<Expense, "date" | "amount" | "category">;

/** How many months back the page loads once: the longest period plus the one before it. */
export const LOOKBACK_MONTHS = 24;

/** First month (YYYY-MM) to load. */
export function lookbackStart(thisMonth: string): string {
  return shiftMonth(thisMonth, 1 - LOOKBACK_MONTHS);
}

export function toTrendExpenses(list: Expense[]): TrendExpense[] {
  return list.map(({ date, amount, category }) => ({ date, amount, category }));
}

/** The view for a period, built from the expenses of the last 24 months. Works in the browser. */
export function trendsFor(
  all: TrendExpense[],
  period: Period,
  today: string,
  selected: string | undefined,
): TrendsView {
  const months = periodMonths(period, monthOf(today));
  const before = previousMonths(period, months);
  const within = (first: string, last: string) =>
    all.filter((e) => monthOf(e.date) >= first && monthOf(e.date) <= last);
  return buildTrendsView(
    period,
    months,
    within(months[0], months.at(-1)!),
    within(before[0], before.at(-1)!),
    today,
    selected,
  );
}

/** All expenses from the first to the last month (YYYY-MM), unsorted. */
export async function listRangeExpenses(db: Db, first: string, last: string): Promise<Expense[]> {
  return db.repo<Expense>("expenses").list({
    where: [
      { field: "date", op: ">=", value: `${first}-01` },
      { field: "date", op: "<=", value: `${last}-31` },
    ],
  });
}

const shortMonth = new Intl.DateTimeFormat("he-IL", { month: "short", timeZone: "UTC" });
const monthLabel = (month: string) =>
  shortMonth.format(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1));

export type TrendsView = {
  period: Period;
  /** No expenses in the period: the screen shows one message and one action. */
  empty: boolean;
  /** A finished month has spending, so the average line and the comparison mean something. */
  comparable: boolean;
  bars: {
    month: string;
    label: string;
    amount: string;
    /** Height, 0 to 1 of the tallest bar. */
    ratio: number;
    /** The running month: not finished yet. */
    partial: boolean;
    selected: boolean;
    top: { name: string; amount: string }[];
  }[];
  /** Where the dashed average line sits, 0 to 1. */
  averageRatio: number;
  total: string;
  average: string;
  /** "12% יותר מהתקופה הקודמת". Undefined when there is nothing to compare with. */
  versus?: { text: string; up: boolean };
  insight?: string;
  categories: {
    name: string;
    total: string;
    sparkPoints: string;
    /** `month` is the finished month the chip compares (short name, e.g. "נוב׳"). */
    chip?: { text: string; up: boolean; month: string };
  }[];
};

/** Months from `first` to `last` (YYYY-MM), both included. */
const monthSpan = (first: string, last: string) =>
  (Number(last.slice(0, 4)) - Number(first.slice(0, 4))) * 12 + Number(last.slice(5, 7)) - Number(first.slice(5, 7)) + 1;
const add = (list: number[]) => list.reduce((t, v) => t + v, 0);
const sum = (list: TrendExpense[]) => add(list.map((e) => e.amount));
const percent = (part: number, whole: number) => Math.round((part / whole) * 100);
const order = (c: string) => CATEGORIES.indexOf(c as (typeof CATEGORIES)[number]);
/** Agorot rounded to whole shekels. */
const wholeShekel = (agorot: number) => Math.round(agorot / 100) * 100;
const round1 = (n: number) => Math.round(n * 10) / 10;

function byCategory(list: TrendExpense[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const e of list) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  return totals;
}

function ranked(totals: Map<string, number>): [string, number][] {
  return [...totals].sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0]));
}

/** The category whose monthly average moved the most against the previous period. */
function insightLine(
  current: Map<string, number>,
  previous: Map<string, number>,
  count: number,
  prevCount: number,
): string | undefined {
  let best: { name: string; diff: number } | undefined;
  for (const name of new Set([...current.keys(), ...previous.keys()])) {
    const diff = wholeShekel((current.get(name) ?? 0) / count - (previous.get(name) ?? 0) / prevCount);
    if (!best || Math.abs(diff) > Math.abs(best.diff)) best = { name, diff };
  }
  // The caller passes a non-empty `previous`, so there is always a candidate.
  const { name, diff } = best!;
  if (diff === 0) return undefined;
  const word = diff > 0 ? "עלתה" : "ירדה";
  return `${name} ${word} ב-${formatShekel(Math.abs(diff))} בחודש לעומת התקופה הקודמת`;
}

/** Last finished month against the average of the other finished months. */
function chipFor(
  series: number[],
  full: boolean[],
  last: number,
  month: string,
): { text: string; up: boolean; month: string } | undefined {
  const others = series.filter((_, i) => full[i] && i !== last);
  if (last < 0 || others.length === 0) return undefined;
  const avg = add(others) / others.length;
  if (avg === 0) return undefined;
  const pct = percent(series[last] - avg, avg);
  if (Math.abs(pct) < CHIP_MIN_PERCENT) return undefined;
  return { text: `${pct > 0 ? "+" : "−"}${Math.abs(pct)}%`, up: pct > 0, month };
}

function sparkline(series: number[]): string {
  const top = Math.max(...series);
  const step = SPARK_WIDTH / Math.max(1, series.length - 1);
  return series.map((v, i) => `${round1(i * step)},${round1(SPARK_HEIGHT - (v / top) * SPARK_HEIGHT)}`).join(" ");
}

/**
 * Everything the trends screen shows.
 * `months` is oldest first. `expenses` are the period's, `previous` the ones to compare with.
 */
export function buildTrendsView(
  period: Period,
  months: string[],
  expenses: TrendExpense[],
  previous: TrendExpense[],
  today: string,
  selected: string | undefined,
): TrendsView {
  const running = monthOf(today);
  const perMonth = months.map((m) => expenses.filter((e) => monthOf(e.date) === m));
  const totals = perMonth.map(sum);
  const full = months.map((m) => m !== running);
  // Months before the first expense (here or in the previous period) are not months of use.
  // Use starts at the first month from which at least half the months have spending,
  // so one old receipt does not turn the empty months after it into months of use.
  const dataMonths = [...new Set([...expenses, ...previous].map((e) => monthOf(e.date)))].sort();
  const last = months.at(-1)!;
  const start =
    dataMonths.find((m) => dataMonths.filter((d) => d >= m).length * 2 >= monthSpan(m, last)) ?? months[0];
  const counted = months.map((m) => m >= start);
  const countedCount = counted.filter(Boolean).length;
  const prevCount = previousMonths(period, months).filter((m) => m >= start).length;
  // Average over finished months. If they have no spending, use the running month,
  // so the average never shows 0 next to a non-zero total.
  const finished = totals.filter((_, i) => full[i] && counted[i]);
  const runningTotals = totals.filter((_, i) => !full[i]);
  const basis = add(finished) > 0 ? finished : runningTotals.length > 0 ? runningTotals : totals;
  const average = add(basis) / basis.length;
  const max = Math.max(...totals, 1);
  const pick = selected !== undefined && months.includes(selected) ? selected : months.at(-1);

  const bars = months.map((month, i) => ({
    month,
    // The current month says "החודש", so the eye finds the newest bar at once.
    label:
      month === running
        ? "החודש"
        : monthLabel(month),
    amount: formatShekel(totals[i]),
    ratio: totals[i] / max,
    partial: !full[i],
    selected: month === pick,
    top: ranked(byCategory(perMonth[i]))
      .slice(0, 3)
      .map(([name, v]) => ({ name, amount: formatShekel(v) })),
  }));

  const prevUsed = previous.filter((e) => monthOf(e.date) >= start);
  const prevDataMonths = new Set(prevUsed.map((e) => monthOf(e.date))).size;
  // Compare only when the previous period has real data: spending in at least half of its months of use.
  const hasPrev = prevCount > 0 && prevDataMonths * 2 >= prevCount;
  const prevAverage = hasPrev ? sum(prevUsed) / prevCount : 0;
  const diff = hasPrev ? percent(average - prevAverage, prevAverage) : 0;
  const versus = !hasPrev
    ? undefined
    : diff === 0
      ? { text: "בלי שינוי מהתקופה הקודמת", up: false }
      : { text: `${Math.abs(diff)}% ${diff > 0 ? "יותר" : "פחות"} מהתקופה הקודמת`, up: diff > 0 };

  const current = byCategory(expenses);
  const usable = full.map((f, i) => f && counted[i]);
  const lastFull = usable.lastIndexOf(true);
  const categories = ranked(current).map(([name, total]) => {
    const series = perMonth.map((list) => byCategory(list).get(name) ?? 0);
    return { name, total: formatShekel(total), sparkPoints: sparkline(series), chip: chipFor(series, usable, lastFull, lastFull < 0 ? "" : monthLabel(months[lastFull])) };
  });

  return {
    period,
    empty: expenses.length === 0,
    comparable: finished.some((t) => t > 0),
    bars,
    averageRatio: average / max,
    total: formatShekel(sum(expenses)),
    average: formatShekel(wholeShekel(average)),
    versus,
    insight: hasPrev ? insightLine(current, byCategory(prevUsed), countedCount, prevCount) : undefined,
    categories,
  };
}
