import { budgetedSpent, loadBudgets, totalStatus, type Budgets } from "@/lib/budgets";
import type { Db } from "@/lib/db";
import { dayLabel, formatShekel, monthOf } from "@/lib/expense-month";
import { EMPTY_PANTRY_TEXT, listItems, lowCountText, type Item } from "@/lib/inventory";
import { loadHomeMeal, loadSyncedSections } from "@/lib/meals";
import { kitchenLines } from "@/lib/shopping";
import { devicesOnText, loadSmartHome, type SmartHomeResult } from "@/lib/smart-home";
import { listMonthExpenses, todayIso, type Expense } from "@/lib/expenses";
import { choresText } from "@/lib/chores";
import { loadToday } from "@/lib/meal-tasks";
import { firstName, type User } from "@/lib/users";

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
export function lastExpenseText(
  expenses: Expense[],
  names: Record<string, string>,
  today: string,
): string | undefined {
  const last = [...expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  )[0];
  if (!last) return undefined;
  const who = names[last.paidBy] || firstName(undefined, last.paidBy);
  const [title, rest] = last.note ? [last.note, last.category] : [last.category, who];
  return `אחרונה: ${title} ${formatShekel(last.amount)} · ${rest} · ${dayLabel(last.date, today)}`;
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
export async function loadHomeInfo(
  db: Db,
  now: Date = new Date(),
  loadHouse: () => Promise<SmartHomeResult> = () => loadSmartHome({ now }),
): Promise<HomeInfo> {
  const today = todayIso(now);
  const month = monthOf(today);
  const pantryLoad = listItems(db);
  const [monthExpenses, budgets, sections, chores, pantry, users, meal, house] = await Promise.all([
    listMonthExpenses(db, month),
    loadBudgets(db),
    pantryLoad.then((items) => loadSyncedSections(db, now, { items })),
    loadToday(db),
    pantryLoad,
    // A tiny collection: list it once with the rest instead of a round trip after them.
    db.repo<User>("users").list(),
    loadHomeMeal(db, now),
    // Home Assistant down or not set up: no live line, never an error on the home screen.
    loadHouse().catch((): SmartHomeResult => ({ ok: false, reason: "down" })),
  ]);

  // The newest expense may be from an earlier month.
  let recent = monthExpenses;
  if (recent.length === 0) {
    recent = await db.repo<Expense>("expenses").list({ orderBy: { field: "date", direction: "desc" }, limit: 1 });
  }
  const byEmail = new Map(users.map((u) => [u.id, u]));
  const names = Object.fromEntries(
    recent.map((e) => [e.paidBy, firstName(byEmail.get(e.paidBy)?.name, e.paidBy, byEmail.get(e.paidBy)?.displayName)]),
  );

  return {
    date: dateLine(now),
    rooms: {
      work: monthTotalText(monthExpenses, budgets),
      kitchen: missingItemsText(kitchenLines(sections), pantry.length),
      service: choresText(chores.today),
      ...(house.ok ? { "smart-home": devicesOnText(house.view) } : {}),
    },
    lastExpense: lastExpenseText(recent, names, today),
    meal,
  };
}
