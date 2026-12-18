import { budgetedSpent, categoryStatus, totalBudget, totalStatus, type Budgets } from "@/lib/budgets";
import { CATEGORIES, isCategory, type Expense } from "@/lib/expenses";
import { firstName } from "@/lib/users";

/** How many of the newest rows show right under the total. */
export const RECENT_COUNT = 3;

/** "2026-03" if the text is a real month, else undefined. */
export function parseMonth(raw: string | undefined): string | undefined {
  return raw !== undefined && /^\d{4}-(0[1-9]|1[0-2])$/.test(raw) ? raw : undefined;
}

export function monthOf(date: string): string {
  return date.slice(0, 7);
}

/** Move a month (YYYY-MM) by whole months. */
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Last day (YYYY-MM-DD) of a month (YYYY-MM). */
export function lastDayOf(month: string): string {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);
}

/** The date a new expense starts on when added from a past month: its last day. Undefined for this month, the future or junk. */
export function pastMonthDate(raw: unknown, today: string): string | undefined {
  const month = parseMonth(typeof raw === "string" ? raw : undefined);
  return month && month < monthOf(today) ? lastDayOf(month) : undefined;
}

/** The "+ הוספת הוצאה" link: from a past month it carries the month and returns to it. */
export function addExpenseHref(month: string, today: string): string {
  if (month >= monthOf(today)) return "/expenses/new";
  return `/expenses/new?month=${month}&from=${encodeURIComponent(`/expenses?month=${month}`)}`;
}

const monthFormat =new Intl.DateTimeFormat("he-IL", { month: "long", timeZone: "UTC" });
const dayFormat = new Intl.DateTimeFormat("he-IL", { day: "numeric", month: "long", timeZone: "UTC" });
const dayYearFormat = new Intl.DateTimeFormat("he-IL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

function utc(date: string): number {
  const [y, m, d] = date.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

/** "מרץ" */
export function monthName(month: string): string {
  return monthFormat.format(utc(`${month}-01`));
}

/** "מרץ 2026" */
export function monthTitle(month: string): string {
  return `${monthName(month)} ${month.slice(0, 4)}`;
}

/** "₪1,234" or "₪1,234.50" (agorot only when not whole). */
export function formatShekel(agorot: number): string {
  const whole = agorot % 100 === 0;
  const text = (agorot / 100).toLocaleString("en-US", {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
  return `₪${text}`;
}

/** "היום", "אתמול", else "10 במרץ" (with the year if it is not this year). */
export function dayLabel(date: string, today: string): string {
  if (date === today) return "היום";
  if (utc(date) === utc(today) - 86_400_000) return "אתמול";
  const sameYear = date.slice(0, 4) === today.slice(0, 4);
  return (sameYear ? dayFormat : dayYearFormat).format(utc(date));
}

export type MonthView = {
  month: string;
  title: string;
  total: string;
  count: number;
  summary: string;
  /** `color` is a stable slot per person (0 ochre, 1 sky, 2 sage), the same every month. */
  payers: { key: string; name: string; amount: string; share: number; color: number }[];
  categories: { name: string; amount: string; ratio: number; over: boolean }[];
  /** The month as one bar: each spent category's share of the total (0-1), biggest first, five at most plus "שאר". */
  shares: { name: string; share: number }[];
  /** "נשאר ₪N מהתקציב" or "חריגה של ₪N". Only when budgets are set. */
  budgetLine?: { text: string; over: boolean };
  /** The newest rows, for the top of the screen. */
  recent: DayGroup[];
  /** Every other row. */
  earlier: DayGroup[];
};

/** `title`: the note, else the category. `sub`: the small line (category and who, or just who). */
type DayItem = { id: string; category: string; note: string; who: string; amount: string; title: string; sub: string };
/** `continued`: the day's heading was already shown in `recent`. */
type DayGroup = { date: string; label: string; items: DayItem[]; continued?: boolean };

const sum = (list: Expense[]) => list.reduce((t, e) => t + e.amount, 0);

/**
 * The compare part of the summary. For the running month it compares with the same
 * dates last month; for a past month it compares with the whole previous month.
 */
function summaryLine(count: number, total: number, prev: Expense[], month: string, today: string): string {
  const running = monthOf(today) === month;
  const bare = count === 0 ? "אין הוצאות" : count === 1 ? "הוצאה אחת" : `${count} הוצאות`;
  const countText = running ? `${bare} החודש` : bare;
  if (count === 0 || prev.length === 0) return countText;
  const prevMonth = shiftMonth(month, -1);
  const prevName = monthName(prevMonth);
  const upTo = running ? `${prevMonth}-${today.slice(8)}` : undefined;
  const compared = upTo ? prev.filter((e) => e.date <= upTo) : prev;
  const diff = total - sum(compared);
  const label = running ? `${bare} עד ${dayFormat.format(utc(today))}` : bare;
  const point = running ? `אותה נקודה ב${prevName}` : prevName;
  if (diff === 0) return `${label} · בדיוק כמו ${running ? "" : "ב"}${point}`;
  return `${label} · ${formatShekel(Math.abs(diff))} ${diff < 0 ? "פחות" : "יותר"} מ${point}`;
}

function daysInMonth(month: string): number {
  return new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).getUTCDate();
}

function daysLeftText(n: number): string {
  if (n === 0) return "(היום האחרון)";
  return n === 1 ? "ליום אחד" : `ל-${n} ימים`;
}

/** The budget line. In the running month it also says how many days are left. */
function budgetLine(expenses: Expense[], budgets: Budgets, month: string, today: string): MonthView["budgetLine"] {
  const spent = budgetedSpent(expenses, budgets);
  const status = totalStatus(spent, budgets);
  if (!status || status.over || monthOf(today) !== month) return status;
  const total = totalBudget(budgets);
  const left = daysInMonth(month) - Number(today.slice(8));
  const rest = `נשארו ${formatShekel(total - spent)} ${daysLeftText(left)}`;
  return { text: `בתקציב: ${formatShekel(spent)} מתוך ${formatShekel(total)} · ${rest}`, over: false };
}

const SHARE_PARTS = 5;

/** Category shares for the one-bar chart. Categories past the fifth join "שאר". */
export function categoryShares(expenses: Expense[]): MonthView["shares"] {
  const totals = new Map<string, number>();
  for (const e of expenses) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  const all = sum(expenses);
  if (all <= 0) return [];
  const rows = [...totals].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const head = rows.slice(0, SHARE_PARTS);
  const rest = all - head.reduce((t, [, v]) => t + v, 0);
  const parts = head.map(([name, v]) => ({ name, share: v / all }));
  return rest > 0 ? [...parts, { name: "שאר", share: rest / all }] : parts;
}

function categoryBars(expenses: Expense[], budgets: Budgets): MonthView["categories"] {
  const totals = new Map<string, number>();
  for (const e of expenses) totals.set(e.category, (totals.get(e.category) ?? 0) + e.amount);
  // A budgeted category always has its own row, even with no spending yet.
  for (const c of Object.keys(budgets)) if (!totals.has(c)) totals.set(c, 0);
  const order = (c: string) => CATEGORIES.indexOf(c as (typeof CATEGORIES)[number]);
  const rows = [...totals].sort((a, b) => b[1] - a[1] || order(a[0]) - order(b[0]));
  const max = Math.max(...rows.map(([, v]) => v));
  return rows.map(([name, v]) => {
    const budget = budgets[name];
    if (budget === undefined) return { name, amount: formatShekel(v), ratio: v / max, over: false };
    const status = categoryStatus(v, budget);
    return { name, amount: status.text, ratio: status.ratio, over: status.over };
  });
}

/** Color slot per person: the allowlist order (first email ochre, second sky). Anyone else gets the third. */
export function payerColor(key: string, order: string[]): number {
  const i = order.indexOf(key.toLowerCase());
  return i >= 0 ? Math.min(i, 2) : 2;
}

function payerSplit(
  expenses: Expense[],
  total: number,
  names: Record<string, string>,
  order: string[],
): MonthView["payers"] {
  const byPayer = new Map<string, number>();
  for (const e of expenses) byPayer.set(e.paidBy, (byPayer.get(e.paidBy) ?? 0) + e.amount);
  return [...byPayer]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([key, v]) => ({
      key,
      name: names[key] ?? firstName(undefined, key),
      amount: formatShekel(v),
      share: v / total,
      color: payerColor(key, order),
    }));
}

function dayGroups(expenses: Expense[], today: string, names: Record<string, string>, inCategory = false): DayGroup[] {
  const sorted = [...expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
  const days: DayGroup[] = [];
  for (const e of sorted) {
    let day = days.at(-1);
    if (day?.date !== e.date) {
      day = { date: e.date, label: dayLabel(e.date, today), items: [] };
      days.push(day);
    }
    const who = names[e.paidBy] ?? firstName(undefined, e.paidBy);
    day.items.push({
      id: e.id,
      category: e.category,
      note: e.note,
      who,
      amount: formatShekel(e.amount),
      title: e.note || e.category,
      sub: e.note && !inCategory ? `${e.category} · ${who}` : who,
    });
  }
  return days;
}

/**
 * Everything the month screen shows.
 * `expenses` are this month's, `previous` last month's, `names` maps email -> first name.
 */
export function buildMonthView(
  month: string,
  expenses: Expense[],
  previous: Expense[],
  names: Record<string, string>,
  today: string,
  budgets: Budgets = {},
  payerOrder: string[] = [],
): MonthView {
  const days = dayGroups(expenses, today, names);
  const total = sum(expenses);
  return {
    month,
    title: monthTitle(month),
    total: formatShekel(total),
    count: expenses.length,
    summary: summaryLine(expenses.length, total, previous, month, today),
    payers: expenses.length ? payerSplit(expenses, total, names, payerOrder) : [],
    categories: expenses.length ? categoryBars(expenses, budgets) : [],
    shares: categoryShares(expenses),
    budgetLine: budgetLine(expenses, budgets, month, today),
    ...splitRecent(days),
  };
}

/** The newest rows under their days, and the rest. A day cut in two shows its heading once. */
function splitRecent(days: DayGroup[]): { recent: DayGroup[]; earlier: DayGroup[] } {
  const recent: DayGroup[] = [];
  const earlier: DayGroup[] = [];
  let left = RECENT_COUNT;
  for (const d of days) {
    const head = d.items.slice(0, left);
    const tail = d.items.slice(left);
    left -= head.length;
    if (head.length) recent.push({ ...d, items: head });
    if (tail.length) earlier.push({ ...d, items: tail, continued: head.length > 0 });
  }
  return { recent, earlier };
}

export type CategoryView = { category: string; title: string; count: number; days: DayGroup[] };

/** One category of the month, for the tap from the category list. Undefined if the name is not a category. */
export function buildCategoryView(
  expenses: Expense[],
  category: string | undefined,
  names: Record<string, string>,
  today: string,
): CategoryView | undefined {
  if (!category || !isCategory(category)) return undefined;
  const rows = expenses.filter((e) => e.category === category);
  return {
    category,
    title: `${category} · ${formatShekel(sum(rows))}`,
    count: rows.length,
    days: dayGroups(rows, today, names, true),
  };
}

/** The link to a month filtered to one category. The current month has no month in the link. */
export function categoryHref(month: string, category: string, thisMonth: string): string {
  const params = new URLSearchParams();
  if (month !== thisMonth) params.set("month", month);
  params.set("cat", category);
  return `/expenses?${params}`;
}
