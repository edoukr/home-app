import { budgetedSpent, loadBudgets, totalStatus, type Budgets } from "@/lib/budgets";
import type { Db } from "@/lib/db";
import { dayLabel, formatShekel, monthOf } from "@/lib/expense-month";
import { countLow, lowCountText } from "@/lib/inventory";
import { activeProjectsText, countActive } from "@/lib/projects";
import { listMonthExpenses, todayIso, type Expense } from "@/lib/expenses";
import type { Todo } from "@/lib/todos";
import { firstName, loadFirstNames } from "@/lib/users";

const dateFormat = new Intl.DateTimeFormat("he-IL", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Asia/Jerusalem",
});

/** "יום רביעי, 3 בדצמבר" (Asia/Jerusalem). */
export function dateLine(now: Date): string {
  return dateFormat.format(now);
}

/** "3 משימות פתוחות", "משימה פתוחה אחת", "אין משימות פתוחות". */
export function openTodosText(count: number): string {
  if (count === 0) return "אין משימות פתוחות";
  if (count === 1) return "משימה פתוחה אחת";
  return `${count} משימות פתוחות`;
}

/** "₪1,234 החודש", or "חריגה מהתקציב" when the month is over the total budget. */
export function monthTotalText(expenses: Expense[], budgets: Budgets = {}): string {
  const total = expenses.reduce((t, e) => t + e.amount, 0);
  if (totalStatus(budgetedSpent(expenses, budgets), budgets)?.over) return "חריגה מהתקציב";
  return `${formatShekel(total)} החודש`;
}

/** "אחרונה: מכולת ₪45.90 · חלב ולחם · היום", or undefined when there are no expenses. */
export function lastExpenseText(
  expenses: Expense[],
  names: Record<string, string>,
  today: string,
): string | undefined {
  const last = [...expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  )[0];
  if (!last) return undefined;
  const name = last.note || names[last.paidBy] || firstName(undefined, last.paidBy);
  return `אחרונה: ${last.category} ${formatShekel(last.amount)} · ${name} · ${dayLabel(last.date, today)}`;
}

export type HomeInfo = {
  date: string;
  /** Section slug -> the bold live line under the room title. */
  rooms: Record<string, string>;
  lastExpense?: string;
};

/** Everything the home screen shows besides the plan itself. */
export async function loadHomeInfo(db: Db, now: Date = new Date()): Promise<HomeInfo> {
  const today = todayIso(now);
  const month = monthOf(today);
  const [monthExpenses, budgets, open, lowCount, activeProjects] = await Promise.all([
    listMonthExpenses(db, month),
    loadBudgets(db),
    db.repo<Todo>("todos").list({ where: [{ field: "done", op: "==", value: false }] }),
    countLow(db),
    countActive(db),
  ]);
  const openIn = (section: string) => open.filter((t) => t.section === section).length;

  // The newest expense may be from an earlier month.
  let recent = monthExpenses;
  if (recent.length === 0) {
    recent = await db.repo<Expense>("expenses").list({ orderBy: { field: "date", direction: "desc" }, limit: 1 });
  }
  const names = await loadFirstNames(db, recent.map((e) => e.paidBy));

  return {
    date: dateLine(now),
    rooms: {
      expenses: monthTotalText(monthExpenses, budgets),
      inventory: lowCountText(lowCount),
      projects: activeProjectsText(activeProjects),
      "smart-home": openTodosText(openIn("smart-home")),
    },
    lastExpense: lastExpenseText(recent, names, today),
  };
}
