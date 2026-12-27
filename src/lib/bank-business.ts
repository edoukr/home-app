import { approveTransaction, businessKey, getTransaction, listPending, rememberPayer, type InboxChoice } from "@/lib/bank-inbox";
import type { Db } from "@/lib/db";
import { isCategory } from "@/lib/expenses";
import type { BankTransaction } from "@/lib/riseup";

export type BusinessChoice = { category: string; paidBy: string };
type BusinessDoc = BusinessChoice & { id: string };

const businessRepo = (db: Db) => db.repo<BusinessDoc>("bank-business-choices");
const docId = (key: string) => encodeURIComponent(key);

/** Remember the category and payer approved for this transaction's business. */
export async function rememberBusiness(db: Db, txId: string, category: string, paidBy: string): Promise<void> {
  const tx = await db.repo<BankTransaction>("bank-transactions").get(txId);
  const key = tx ? businessKey(tx.businessName) : "";
  if (key && isCategory(category)) await businessRepo(db).set(docId(key), { category, paidBy });
}

/** Business key -> the last approved category and payer. */
export async function loadBusinessChoices(db: Db): Promise<Record<string, BusinessChoice>> {
  const out: Record<string, BusinessChoice> = {};
  for (const d of await businessRepo(db).list()) {
    if (isCategory(d.category)) out[decodeURIComponent(d.id)] = { category: d.category, paidBy: d.paidBy };
  }
  return out;
}

/** The remembered choice for a business, if its payer is still a known person. */
export function knownChoice(
  key: string,
  choices: Record<string, BusinessChoice>,
  known: string[],
): BusinessChoice | undefined {
  const c = key ? choices[key] : undefined;
  return c && known.includes(c.paidBy) ? c : undefined;
}

/** Pending transactions whose business was approved before. */
export async function listKnownPending(db: Db, known: string[]): Promise<BankTransaction[]> {
  const choices = await loadBusinessChoices(db);
  return (await listPending(db)).filter((tx) => !tx.likelyDuplicate && knownChoice(businessKey(tx.businessName), choices, known));
}

/** Approve every pending one from a remembered business, with its remembered category and payer. */
export async function approveKnown(db: Db, known: string[], now: Date = new Date()): Promise<number> {
  const choices = await loadBusinessChoices(db);
  let approved = 0;
  for (const tx of await listPending(db)) {
    if (tx.likelyDuplicate) continue;
    const choice = knownChoice(businessKey(tx.businessName), choices, known);
    if (choice && (await approveTransaction(db, tx.id, choice.paidBy, choice.category, now)) === "ok") approved++;
  }
  return approved;
}

/**
 * Approve the picked rows, each with the category and payer shown on its row, and remember both
 * like a single approve does. Returns the dates of the ones this call approved.
 */
export async function approveChosen(db: Db, choices: InboxChoice[], now: Date = new Date()): Promise<string[]> {
  const dates: string[] = [];
  for (const choice of choices) {
    const tx = await getTransaction(db, choice.id);
    if (!tx || (await approveTransaction(db, choice.id, choice.paidBy, choice.category, now)) !== "ok") continue;
    await rememberPayer(db, choice.id, choice.paidBy);
    await rememberBusiness(db, choice.id, choice.category, choice.paidBy);
    dates.push(tx.date);
  }
  return dates;
}
