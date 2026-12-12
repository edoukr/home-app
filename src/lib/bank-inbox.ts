import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { addExpense, isCategory, type Category } from "@/lib/expenses";
import type { Receipt } from "@/lib/receipts";
import type { BankTransaction } from "@/lib/riseup";

const repoOf = (db: Db) => db.repo<BankTransaction>("bank-transactions");

/** Pending transactions, newest first. */
export async function listPending(db: Db): Promise<BankTransaction[]> {
  const all = await repoOf(db).list({ where: [{ field: "status", op: "==", value: "pending" }] });
  return all.sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
}

export async function countPending(db: Db): Promise<number> {
  return (await listPending(db)).length;
}

/** "3 לאישור מהבנק" */
export function pendingText(count: number): string {
  return `${count} לאישור מהבנק`;
}

export type InboxRow = {
  id: string;
  business: string;
  amount: string;
  date: string;
  category: Category;
  /** "תשלום 2/6", or "". */
  installment: string;
  duplicate: boolean;
  /** Card/account name from the bank, or "". */
  account: string;
  /** Key of the business in the memory ("" when the bank gave no name). */
  businessKey: string;
};

/** Same business, however the bank spells the spaces and case. */
export function businessKey(name: string): string {
  return name.trim().replace(/\s+/g, " ").toLowerCase();
}

export function toInboxRow(tx: BankTransaction, today: string): InboxRow {
  return {
    id: tx.id,
    business: tx.businessName || "ללא שם",
    amount: formatShekel(tx.amount),
    date: dateText(tx.date, today),
    category: tx.category,
    installment: tx.installment ? `תשלום ${tx.installment}` : "",
    duplicate: tx.likelyDuplicate,
    account: tx.accountNickname,
    businessKey: businessKey(tx.businessName),
  };
}

export type InboxDay = { date: string; rows: InboxRow[] };

/** Group rows under their day text, in the order the days first appear. */
export function groupByDay(rows: InboxRow[]): InboxDay[] {
  const days: InboxDay[] = [];
  for (const row of rows) {
    const day = days.find((d) => d.date === row.date);
    if (day) day.rows.push(row);
    else days.push({ date: row.date, rows: [row] });
  }
  return days;
}

/** Agorot -> "12.50", the text the expense form rules accept. */
export function agorotText(agorot: number): string {
  return `${Math.floor(agorot / 100)}.${String(agorot % 100).padStart(2, "0")}`;
}

/** Move pending -> `status`. True only for the call that made the change. */
async function claim(db: Db, id: string, status: "approved" | "ignored"): Promise<BankTransaction | undefined> {
  let claimed = false;
  const after = await repoOf(db).mutate(id, (doc) => {
    claimed = doc.status === "pending";
    return claimed ? { status } : undefined;
  });
  return claimed ? after : undefined;
}

export type DecisionResult = "ok" | "missing" | "invalid";

/** Make an expense from a pending transaction (paid by `paidBy`) and mark it approved. */
export async function approveTransaction(
  db: Db,
  id: string,
  paidBy: string,
  categoryInput?: string,
  now: Date = new Date(),
): Promise<DecisionResult> {
  const tx = await claim(db, id, "approved");
  if (!tx) return "missing";
  const category = categoryInput && isCategory(categoryInput) ? categoryInput : tx.category;
  const result = await addExpense(
    db,
    paidBy,
    { amount: agorotText(tx.amount), category, note: tx.businessName, date: tx.date },
    now,
    (await db.repo<Receipt>("receipts").list({ where: [{ field: "txId", op: "==", value: id }] })).length > 0 ? "gmail" : "riseup",
  );
  if (!result.ok) {
    await repoOf(db).update(id, { status: "pending" });
    return "invalid";
  }
  await repoOf(db).update(id, { expenseId: result.expense.id });
  return "ok";
}

export async function ignoreTransaction(db: Db, id: string): Promise<DecisionResult> {
  return (await claim(db, id, "ignored")) ? "ok" : "missing";
}

/** Approve every pending one with its guessed category, entered by `paidBy`. */
export async function approveAll(db: Db, paidBy: string, now: Date = new Date()): Promise<number> {
  let approved = 0;
  for (const tx of await listPending(db)) {
    if ((await approveTransaction(db, tx.id, paidBy, undefined, now)) === "ok") approved++;
  }
  return approved;
}
