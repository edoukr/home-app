import { logBudgets } from "@/lib/audit-settings";
import type { Db, Doc } from "@/lib/db";
import { formatShekel, monthOf, shiftMonth } from "@/lib/expense-month";
import { CATEGORIES, isCategory, isTooBigAmount, parseAmountToAgorot, type Expense } from "@/lib/expenses";

/** Monthly budget per category, in agorot. A missing category has no budget. */
export type Budgets = Partial<Record<string, number>>;

export const BUDGET_DOC = "household";

export const BUDGET_ERROR = "הסכום צריך להיות מספר גדול מאפס, עד שתי ספרות אחרי הנקודה, למשל 12.50";
export const BUDGET_TOO_BIG = "הסכום גדול מדי, המקסימום הוא ₪1,000,000";

export type BudgetResult =
  | { ok: true; value: Budgets }
  | { ok: false; errors: Record<string, string> };

/** One input per category. Empty means no budget. */
export function validateBudgets(input: Record<string, string>): BudgetResult {
  const value: Budgets = {};
  const errors: Record<string, string> = {};
  for (const category of CATEGORIES) {
    const raw = (input[category] ?? "").trim();
    if (raw === "") continue;
    const agorot = parseAmountToAgorot(raw);
    if (agorot === undefined) errors[category] = isTooBigAmount(raw) ? BUDGET_TOO_BIG : BUDGET_ERROR;
    else value[category] = agorot;
  }
  return Object.keys(errors).length > 0 ? { ok: false, errors } : { ok: true, value };
}

type BudgetDoc = Doc & Record<string, unknown>;

/** Read the household budgets. Ignores anything that is not a known category with a positive number. */
export async function loadBudgets(db: Db): Promise<Budgets> {
  const doc = await db.repo<BudgetDoc>("budgets").get(BUDGET_DOC);
  const budgets: Budgets = {};
  for (const [key, value] of Object.entries(doc ?? {})) {
    if (isCategory(key) && typeof value === "number" && value > 0) budgets[key] = value;
  }
  return budgets;
}

export type SaveBudgetsResult = { ok: true } | { ok: false; errors: Record<string, string> };

/** Validate and replace the household budgets. */
export async function saveBudgets(db: Db, input: Record<string, string>, actor = "", now: Date = new Date()): Promise<SaveBudgetsResult> {
  const result = validateBudgets(input);
  if (!result.ok) return result;
  const before = actor ? await loadBudgets(db) : {};
  await db.repo<BudgetDoc>("budgets").set(BUDGET_DOC, result.value);
  if (actor) await logBudgets(db, actor, before, result.value, now);
  return { ok: true };
}

/** Budget input text for the form: "1200" or "1200.50". */
export function budgetInputText(agorot: number | undefined): string {
  if (agorot === undefined) return "";
  return agorot % 100 === 0 ? String(agorot / 100) : (agorot / 100).toFixed(2);
}

export type BudgetHint = {
  /** The average rounded to ₪50, in agorot. Undefined when there is no history or it rounds to zero. */
  suggested?: number;
  /** "ממוצע ₪Y · חודש שעבר ₪X". Empty when there is no history. */
  text: string;
};

const HISTORY_MONTHS = 3;
const SUGGEST_STEP = 5000;

/**
 * Per category, what was spent in the last finished months, to help set a budget.
 * `thisMonth` is YYYY-MM (Asia/Jerusalem); the running month is left out.
 * The average divides by the finished months since the household's first expense (up to 3),
 * so months with no spending in a category count as zero. Months before the first expense do not.
 */
export function budgetHints(
  expenses: Pick<Expense, "date" | "amount" | "category">[],
  thisMonth: string,
): Record<string, BudgetHint> {
  const months = Array.from({ length: HISTORY_MONTHS }, (_, i) => shiftMonth(thisMonth, -(i + 1)));
  const hints: Record<string, BudgetHint> = {};
  // months[0] is the newest. Count from the oldest month that has any expense.
  const oldestWithData = months.reduce((found, m, i) => (expenses.some((e) => monthOf(e.date) === m) ? i : found), -1);
  const counted = oldestWithData + 1;
  for (const category of CATEGORIES) {
    const totals = months.map((m) =>
      expenses.filter((e) => e.category === category && monthOf(e.date) === m).reduce((t, e) => t + e.amount, 0),
    );
    const sum = totals.slice(0, counted).reduce((t, v) => t + v, 0);
    if (sum === 0) {
      hints[category] = { text: "" };
      continue;
    }
    // Whole shekels: "₪167", not "₪166.67".
    const average = Math.round(sum / counted / 100) * 100;
    const rounded = Math.round(average / SUGGEST_STEP) * SUGGEST_STEP;
    const span = counted === 1 ? "חודש אחד" : `${counted} חודשים`;
    hints[category] = {
      suggested: rounded > 0 ? rounded : undefined,
      text: `ממוצע ${formatShekel(average)} בחודש (${span}) · חודש שעבר ${formatShekel(totals[0])}`,
    };
  }
  return hints;
}

/** Form values with the suggestions filled in. Categories without a suggestion keep their value. */
export function fillFromAverage(
  hints: Record<string, BudgetHint>,
  current: Record<string, string>,
): Record<string, string> {
  const next = { ...current };
  for (const [category, hint] of Object.entries(hints)) {
    if (hint.suggested !== undefined) next[category] = budgetInputText(hint.suggested);
  }
  return next;
}

export type BudgetStatus = {
  /** "₪X מתוך ₪Y", or "חריגה של ₪Z" when over. */
  text: string;
  over: boolean;
  /** Share of the budget used, capped at 1. */
  ratio: number;
};

export function categoryStatus(spent: number, budget: number): BudgetStatus {
  if (spent > budget) return { text: `חריגה של ${formatShekel(spent - budget)}`, over: true, ratio: 1 };
  return { text: `${formatShekel(spent)} מתוך ${formatShekel(budget)}`, over: false, ratio: spent / budget };
}

export function totalBudget(budgets: Budgets): number {
  return Object.values(budgets).reduce<number>((t, v) => t + (v ?? 0), 0);
}

/** Spending in categories that have a budget. Other categories do not count against the budget. */
export function budgetedSpent(expenses: Expense[], budgets: Budgets): number {
  return expenses.reduce((t, e) => ((budgets[e.category] ?? 0) > 0 ? t + e.amount : t), 0);
}

/** Budgeted spending against the sum of budgets. `spent` is budgeted spending only (see budgetedSpent). Undefined when no budget is set. */
export function totalStatus(spent: number, budgets: Budgets): { text: string; over: boolean } | undefined {
  const total = totalBudget(budgets);
  if (total === 0) return undefined;
  if (spent > total) return { text: `חריגה של ${formatShekel(spent - total)}`, over: true };
  return { text: `נשאר ${formatShekel(total - spent)} מהתקציב`, over: false };
}
