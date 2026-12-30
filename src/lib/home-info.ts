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

/** The parts of the last-expense line, so the page isolates each one (a note ending in English or digits must not swallow the amount). */
export type LastExpenseParts = { name: string; amount: string; category?: string; day: string };

/** The newest expense as parts, or undefined when there are no expenses. */
export function lastExpenseParts(expenses: Expense[], today: string): LastExpenseParts | undefined {
  const last = [...expenses].sort(
    (a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id),
  )[0];
  if (!last) return undefined;
  // No payer name: the house is one unit (PRODUCT.md rule 4).
  const amount = formatShekel(last.amount);
  const day = dayLabel(last.date, today);
  return last.note
    ? { name: last.note, amount, category: last.category, day }
    : { name: last.category, amount, day };
}

/** "אחרונה: מכולת ₪45.90 · היום" as plain text, or undefined when there are no expenses. */
export function lastExpenseText(expenses: Expense[], today: string): string | undefined {
  const p = lastExpenseParts(expenses, today);
  if (!p) return undefined;
  return `אחרונה: ${p.name} ${p.amount} · ${p.category ? `${p.category} · ` : ""}${p.day}`;
}

export type HomeInfo = {
  /** Section slug -> the bold live line under the room title. */
  rooms: Record<string, string>;
  lastExpense?: string;
  lastExpenseParts?: LastExpenseParts;
  /** The next meal within a week, shown on the kitchen tile. */
  meal?: { text: string; href: string };
};

/** How long the home screen waits for Home Assistant before showing no live line. */
export const HOUSE_WAIT_MS = 1500;

const HOUSE_DOWN: SmartHomeResult = { ok: false, reason: "down" };

/** The house result, or "down" when it fails or takes longer than `ms`. */
export async function houseWithin(
  loadHouse: () => Promise<SmartHomeResult>,
  ms: number = HOUSE_WAIT_MS,
): Promise<SmartHomeResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<SmartHomeResult>((resolve) => {
    timer = setTimeout(() => resolve(HOUSE_DOWN), ms);
  });
  try {
    return await Promise.race([loadHouse().catch((): SmartHomeResult => HOUSE_DOWN), late]);
  } finally {
    clearTimeout(timer);
  }
}

/** Everything the home screen shows besides the plan itself. */
export async function loadHomeInfo(
  db: Db,
  now: Date = new Date(),
  loadHouse: () => Promise<SmartHomeResult> = () => loadSmartHome({ now }),
): Promise<HomeInfo> {
  const today = todayIso(now);
  const month = monthOf(today);
  const pantryLoad = listItems(db);
  const [monthExpenses, budgets, sections, chores, pantry, meal, house] = await Promise.all([
    listMonthExpenses(db, month),
    loadBudgets(db),
    pantryLoad.then((items) => loadSyncedSections(db, now, { items })),
    loadToday(db),
    pantryLoad,
    loadHomeMeal(db, now),
    // Home Assistant down or not set up: no live line, never an error on the home screen.
    houseWithin(loadHouse),
  ]);

  // The newest expense may be from an earlier month.
  let recent = monthExpenses;
  if (recent.length === 0) {
    recent = await db.repo<Expense>("expenses").list({ orderBy: { field: "date", direction: "desc" }, limit: 1 });
  }

  return {
    rooms: {
      work: monthTotalText(monthExpenses, budgets),
      kitchen: missingItemsText(kitchenLines(sections), pantry.length),
      service: choresText(chores.today),
      ...(house.ok ? { "smart-home": devicesOnText(house.view) } : {}),
    },
    lastExpense: lastExpenseText(recent, today),
    lastExpenseParts: lastExpenseParts(recent, today),
    meal,
  };
}
