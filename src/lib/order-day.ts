import { clock, dayOf, getChore, linkExpenses, logOnDay, markDone } from "@/lib/chores";
import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { addExpense, validateExpense } from "@/lib/expenses";
import { ERRORS, expenseNote, linesCategory, loadSections, sectionLines } from "@/lib/shopping";
import { listStores } from "@/lib/stores";

/** One store on the order sheet. */
export type OrderStore = {
  /** "" is "בלי חנות". */
  storeId: string;
  title: string;
  count: number;
  /** The store sends receipts by mail, so the amount can be left empty. */
  mail: boolean;
};

export type OrderInfo = {
  /** Products on the list, all stores. */
  count: number;
  /** The line on the card. */
  text: string;
  stores: OrderStore[];
};

/** The toast after saving the order: the amount written to משרד, or just "done" when nothing was written. `total` is in agorot. */
export function orderToastText(total: number): string {
  return total > 0 ? `נרשמה הוצאה ${formatShekel(total)}` : "הזמנת סופר ✓";
}

/** "5 מוצרים ברשימה" (the card title already says it is order day). */
export function orderText(count: number): string {
  if (count === 0) return "הרשימה ריקה";
  return `${count === 1 ? "מוצר אחד" : `${count} מוצרים`} ברשימה`;
}

/** The label of an amount field: a question when there is one field, else the store ("שאר הדברים" for no store). */
export function amountLabel(store: Pick<OrderStore, "storeId" | "title">, stores: number): string {
  if (stores === 1) return "כמה שילמנו? (₪)";
  return `${store.storeId === "" ? "שאר הדברים" : store.title} (₪)`;
}

/** The shopping list as the order card and the sheet need it: all stores, nothing ticked off. */
export async function loadOrder(db: Db): Promise<OrderInfo> {
  const [sections, stores] = await Promise.all([loadSections(db), listStores(db)]);
  const rows = sections.map((s) => ({
    storeId: s.storeId,
    title: s.title,
    count: sectionLines(s).length,
    mail: (stores.find((st) => st.id === s.storeId)?.senders.length ?? 0) > 0,
  }));
  const count = rows.reduce((sum, r) => sum + r.count, 0);
  return { count, text: orderText(count), stores: rows };
}

export type OrderResult =
  /** `logId` is the order's log (for "בטל"), null when ordered already; `total` is in agorot. */
  | { ok: true; expenses: number; logId: string | null; total: number }
  | { ok: false; notFound: true }
  | { ok: false; errors: Record<string, string> };

/**
 * "הוזמן": one expense per store that has an amount (category from its lines, payer = who tapped),
 * then the chore is done. Stores left empty are skipped, their mail receipt will do it.
 * Nothing is saved when any amount is bad.
 */
export async function saveOrder(
  db: Db,
  choreId: string,
  paidBy: string,
  amounts: Record<string, string>,
  now: number = clock(),
): Promise<OrderResult> {
  const chore = await getChore(db, choreId);
  if (chore?.kind !== "order") return { ok: false, notFound: true };
  // Ordered already today: nothing more to save (undo it first to order again).
  if (await logOnDay(db, choreId, dayOf(now))) return { ok: true, expenses: 0, logId: null, total: 0 };

  const sections = await loadSections(db);
  const date = new Date(now);
  const errors: Record<string, string> = {};
  const inputs: { amount: string; category: string; note: string }[] = [];
  for (const section of sections) {
    const amount = (amounts[section.storeId] ?? "").trim();
    if (amount === "") continue;
    const lines = sectionLines(section);
    const input = {
      amount,
      category: linesCategory(lines),
      note: expenseNote(section.storeId === "" ? "" : section.title, lines.map((l) => l.name)),
    };
    if (validateExpense(input, date).ok) inputs.push(input);
    else errors[section.storeId] = ERRORS.amount;
  }
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const expenseIds: string[] = [];
  let total = 0;
  for (const input of inputs) {
    const added = await addExpense(db, paidBy, input, date);
    // The amount was checked above, so this always saves.
    const { expense } = added as Extract<typeof added, { ok: true }>;
    expenseIds.push(expense.id);
    total += expense.amount;
  }
  const done = await markDone(db, choreId, paidBy, now);
  await linkExpenses(db, done!.logId, expenseIds);
  return { ok: true, expenses: inputs.length, logId: done!.logId, total };
}
