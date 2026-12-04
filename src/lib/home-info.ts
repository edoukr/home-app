import { budgetedSpent, loadBudgets, totalStatus, type Budgets } from "@/lib/budgets";
import type { Db } from "@/lib/db";
import { dayLabel, formatShekel, monthOf } from "@/lib/expense-month";
import { listItems, lowCountText, lowItems, type Item } from "@/lib/inventory";
import { ACTIVE_STATUS, activeProjectsText, listOpenTasks, listProjects, nextTaskText } from "@/lib/projects";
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

/** "₪1,234 החודש", plus a second line with the budget state when a budget is set. */
export function monthTotalText(expenses: Expense[], budgets: Budgets = {}): string {
  const total = expenses.reduce((t, e) => t + e.amount, 0);
  const status = totalStatus(budgetedSpent(expenses, budgets), budgets);
  const line = `${formatShekel(total)} החודש`;
  return status ? `${line}\n${status.text}` : line;
}

const MAX_NAMES = 2;

/** "חסר: חלב, יוגורט +6", or "הכול במלאי" when nothing is missing. */
export function missingItemsText(items: readonly Pick<Item, "name">[]): string {
  if (items.length === 0) return lowCountText(0);
  const names = items.slice(0, MAX_NAMES).map((i) => i.name).join(", ");
  const more = items.length - MAX_NAMES;
  return `חסר: ${names}${more > 0 ? ` +${more}` : ""}`;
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
  const [monthExpenses, budgets, open, inventory, projects, tasks] = await Promise.all([
    listMonthExpenses(db, month),
    loadBudgets(db),
    db.repo<Todo>("todos").list({ where: [{ field: "done", op: "==", value: false }] }),
    listItems(db),
    listProjects(db),
    listOpenTasks(db),
  ]);
  const activeProjects = projects.filter((p) => p.status === ACTIVE_STATUS);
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
      inventory: missingItemsText(lowItems(inventory)),
      projects: nextTaskText(activeProjects, tasks) ?? activeProjectsText(activeProjects.length),
      // Smart home is not built yet: say nothing until there is a task.
      "smart-home": openIn("smart-home") === 0 ? "" : openTodosText(openIn("smart-home")),
    },
    lastExpense: lastExpenseText(recent, names, today),
  };
}
