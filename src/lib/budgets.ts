import { logBudgets } from "@/lib/audit-settings";
import type { Db, Doc } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { CATEGORIES, isCategory, isTooBigAmount, parseAmountToAgorot, type Expense } from "@/lib/expenses";

/** Monthly budget per category, in agorot. A missing category has no budget. */
export type Budgets = Partial<Record<string, number>>;

export const BUDGET_DOC = "household";

export const BUDGET_ERROR = "צריך סכום גדול מאפס, עד שתי ספרות אחרי הנקודה";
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
