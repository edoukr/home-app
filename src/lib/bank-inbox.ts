import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { addExpense, isCategory, type Category, type ExpenseSource } from "@/lib/expenses";
import { COLLECTION as PHOTO_RECEIPTS } from "@/lib/receipt-history";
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
  /** The receipt photo joined to it, in one line ("קבלה מצולמת ₪523.40 · הנחה ₪128.78"), or "". */
  receipt: string;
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
    receipt: "",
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

/** A transaction a receipt joined: a receipt photo, or a receipt email. */
async function sourceOf(db: Db, txId: string): Promise<ExpenseSource> {
  const has = async (collection: string) => (await db.repo<{ id: string; txId?: string }>(collection).list({ where: [{ field: "txId", op: "==", value: txId }] })).length > 0;
  if (await has(PHOTO_RECEIPTS)) return "receipt";
  return (await has("receipts")) ? "gmail" : "riseup";
}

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
    await sourceOf(db, id),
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

/** "להוסיף בכל זאת": an ignored row becomes an expense now. "missing" when it is not ignored (any more). */
export async function approveIgnored(db: Db, id: string, paidBy: string, category?: string, now: Date = new Date()): Promise<DecisionResult> {
  if ((await unignoreTransaction(db, id)) !== "ok") return "missing";
  return approveTransaction(db, id, paidBy, category, now);
}

/** Undo "התעלם": an ignored transaction goes back to pending. "missing" when it is not ignored (any more). */
export async function unignoreTransaction(db: Db, id: string): Promise<DecisionResult> {
  let restored = false;
  await repoOf(db).mutate(id, (doc) => {
    restored = doc.status === "ignored";
    return restored ? { status: "pending" } : undefined;
  });
  return restored ? "ok" : "missing";
}

/** Ignore every pending one of `ids` (each once). Returns the ones this call ignored, in the order asked. */
export async function ignoreMany(db: Db, ids: string[]): Promise<BankTransaction[]> {
  const out: BankTransaction[] = [];
  for (const id of new Set(ids)) {
    const tx = await claim(db, id, "ignored");
    if (tx) out.push(tx);
  }
  return out;
}

/** Undo a multi-row "התעלם": every one of `ids` that is still ignored goes back to pending. Returns how many. */
export async function unignoreMany(db: Db, ids: string[]): Promise<number> {
  let count = 0;
  for (const id of new Set(ids)) if ((await unignoreTransaction(db, id)) === "ok") count++;
  return count;
}

/** "נבחרו 3 תנועות" above the multi-row buttons. */
export function pickedText(count: number): string {
  return count === 1 ? "נבחרה תנועה אחת" : `נבחרו ${count} תנועות`;
}

/** A picked inbox row: its id with the category and payer shown on it. */
export type InboxChoice = { id: string; category: string; paidBy: string };

/** The most rows one multi-row decision takes. */
export const MAX_PICKED = 500;

const okId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200 && !v.includes("/");

/** Picked ids from a client call. Anything odd is dropped; repeats are kept once. */
export function parsePickedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.filter(okId))].slice(0, MAX_PICKED);
}

/** Picked rows from a client call. Rows with a bad id are dropped; a bad category or payer becomes "". */
export function parseChoices(raw: unknown): InboxChoice[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: InboxChoice[] = [];
  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const { id, category, paidBy } = item as Record<string, unknown>;
    if (!okId(id) || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, category: typeof category === "string" ? category : "", paidBy: typeof paidBy === "string" ? paidBy : "" });
  }
  return out.slice(0, MAX_PICKED);
}

/** One transaction by id, for the message after a decision. */
export function getTransaction(db: Db, id: string): Promise<BankTransaction | undefined> {
  return repoOf(db).get(id);
}

type AccountPayer = { id: string; paidBy: string };
const payerRepo = (db: Db) => db.repo<AccountPayer>("bank-account-payers");
const accountKey = (account: string) => encodeURIComponent(account);

/** Remember who paid for this transaction's card/account, so the next one defaults to them. */
export async function rememberPayer(db: Db, txId: string, paidBy: string): Promise<void> {
  const tx = await repoOf(db).get(txId);
  if (tx?.accountNickname) await payerRepo(db).set(accountKey(tx.accountNickname), { paidBy });
}

/** Account name -> the last payer chosen for it. */
export async function loadAccountPayers(db: Db): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const p of await payerRepo(db).list()) out[decodeURIComponent(p.id)] = p.paidBy;
  return out;
}

export type AccountRow = { account: string; paidBy: string };

/** Every card/account the bank has sent (any status), with its saved payer ("" = not set). */
export async function listAccountRows(db: Db): Promise<AccountRow[]> {
  const names = new Set<string>();
  for (const tx of await repoOf(db).list()) if (tx.accountNickname) names.add(tx.accountNickname);
  const saved = await loadAccountPayers(db);
  return [...names].sort((a, b) => a.localeCompare(b, "he")).map((account) => ({ account, paidBy: saved[account] ?? "" }));
}

/** Save the owner of each card/account. Empty or unknown people clear the saved owner. Returns how many are set. */
export async function saveAccountPayers(db: Db, choices: AccountRow[], known: string[]): Promise<number> {
  const accounts = new Set((await listAccountRows(db)).map((r) => r.account));
  let set = 0;
  for (const { account, paidBy } of choices) {
    if (!accounts.has(account)) continue;
    if (known.includes(paidBy)) {
      await payerRepo(db).set(accountKey(account), { paidBy });
      set++;
    } else await payerRepo(db).delete(accountKey(account));
  }
  return set;
}

/** The default payer for an account: the remembered one if still a known person, else `me`. */
export function defaultPayer(account: string, remembered: Record<string, string>, known: string[], me: string): string {
  const who = remembered[account];
  return who !== undefined && known.includes(who) ? who : me;
}

/** How many pending ones are marked "כנראה כבר נרשם". */
export async function countHeld(db: Db): Promise<number> {
  return (await listPending(db)).filter((tx) => tx.likelyDuplicate).length;
}

/** Approve every pending one (except "כנראה כבר נרשם") with its guessed category. Each goes to its account's last payer, else `paidBy`. */
export async function approveAll(
  db: Db,
  paidBy: string,
  now: Date = new Date(),
  known: string[] = [paidBy],
): Promise<number> {
  let approved = 0;
  const remembered = await loadAccountPayers(db);
  for (const tx of await listPending(db)) {
    if (tx.likelyDuplicate) continue; // "כנראה כבר נרשם": only a person adds it (rule 8)
    const who = defaultPayer(tx.accountNickname, remembered, known, paidBy);
    if ((await approveTransaction(db, tx.id, who, undefined, now)) === "ok") approved++;
  }
  return approved;
}
