import { budgetedSpent, loadBudgets, totalStatus, type Budgets } from "@/lib/budgets";
import type { Db } from "@/lib/db";
import { dayLabel, formatShekel, monthOf } from "@/lib/expense-month";
import { EMPTY_PANTRY_TEXT, listItems, lowCountText, type Item } from "@/lib/inventory";
import { loadHomeMeal, loadSyncedSections } from "@/lib/meals";
import { allLines } from "@/lib/shopping";
import { homeProjectsText, listOpenTasks, listProjects } from "@/lib/projects";
import { listMonthExpenses, todayIso, type Expense } from "@/lib/expenses";
import { choresText } from "@/lib/chores";
import { loadToday } from "@/lib/meal-tasks";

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

/** "₪1,234 החודש", plus a second line with the budget state when a budget is set. */
export function monthTotalText(expenses: Expense[], budgets: Budgets = {}): string {
  const total = expenses.reduce((t, e) => t + e.amount, 0);
  const status = totalStatus(budgetedSpent(expenses, budgets), budgets);
  const line = `${formatShekel(total)} החודש`;
  return status ? `${line}\n${status.text}` : line;
}

const MAX_NAMES = 2;

/** "חסר: חלב, יוגורט ועוד 6", "הכול במלאי" when nothing is missing, or a prompt to start when nothing is tracked. */
export function missingItemsText(items: readonly Pick<Item, "name">[], pantryCount = 1): string {
  if (pantryCount === 0 && items.length === 0) return EMPTY_PANTRY_TEXT;
  if (items.length === 0) return lowCountText(0);
  const names = items.slice(0, MAX_NAMES).map((i) => i.name).join(", ");
  const more = items.length - MAX_NAMES;
  return `חסר: ${names}${more > 0 ? ` ועוד ${more}` : ""}`;
}

/** "אחרונה: מכולת ₪45.90 · חלב ולחם · היום", or undefined when there are no expenses. */
export function lastExpenseText(expenses: Expense[], today: string): string | undefined {
  const last = [...expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  )[0];
  if (!last) return undefined;
  const amount = formatShekel(last.amount);
  const when = dayLabel(last.date, today);
  return last.note ? `אחרונה: ${last.note} ${amount} · ${last.category} · ${when}` : `אחרונה: ${last.category} ${amount} · ${when}`;
}

export type HomeInfo = {
  date: string;
  /** Section slug -> the bold live line under the room title. */
  rooms: Record<string, string>;
  lastExpense?: string;
  /** The next meal within a week, shown on the kitchen tile. */
  meal?: { text: string; href: string };
};

/** Everything the home screen shows besides the plan itself. */
export async function loadHomeInfo(db: Db, now: Date = new Date()): Promise<HomeInfo> {
  const today = todayIso(now);
  const month = monthOf(today);
  const pantryLoad = listItems(db);
  const [monthExpenses, budgets, sections, projects, tasks, chores, pantry, meal] = await Promise.all([
    listMonthExpenses(db, month),
    loadBudgets(db),
    pantryLoad.then((items) => loadSyncedSections(db, now, { items })),
    listProjects(db),
    listOpenTasks(db),
    loadToday(db),
    pantryLoad,
    loadHomeMeal(db, now),
  ]);

  // The newest expense may be from an earlier month.
  let recent = monthExpenses;
  if (recent.length === 0) {
    recent = await db.repo<Expense>("expenses").list({ orderBy: { field: "date", direction: "desc" }, limit: 1 });
  }

  return {
    date: dateLine(now),
    rooms: {
      work: monthTotalText(monthExpenses, budgets),
      kitchen: missingItemsText(allLines(sections), pantry.length),
      workshop: homeProjectsText(projects, tasks),
      service: choresText(chores.today),
    },
    lastExpense: lastExpenseText(recent, today),
    meal,
  };
}
