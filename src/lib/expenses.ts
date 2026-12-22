import { expenseChanges, expenseLabel, recordEvent, sourceName } from "@/lib/audit";
import type { Db } from "@/lib/db";

export const CATEGORIES = ["מכולת", "חשבונות", "בית", "רכב", "אוכל בחוץ", "בריאות", "בילויים", "אחר"] as const;
export type Category = (typeof CATEGORIES)[number];

export const MAX_NOTE_LENGTH = 200;
export const MAX_AMOUNT_AGOROT = 100_000_000; // ₪1,000,000

export type Expense = {
  id: string;
  /** Integer agorot (1/100 ₪). */
  amount: number;
  category: Category;
  note: string;
  /** Local calendar date, YYYY-MM-DD. */
  date: string;
  paidBy: string;
  createdAt: string;
  /** Where it came from. Old expenses have none (counted as manual). */
  source?: ExpenseSource;
};

export const EXPENSE_SOURCES = ["manual", "riseup", "gmail", "receipt"] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export type ExpenseInput = {
  amount?: string;
  category?: string;
  note?: string;
  date?: string;
};

export type ExpenseField = "amount" | "category" | "date" | "note";
export type ValidExpense = { amount: number; category: Category; note: string; date: string };
export type ValidationResult =
  | { ok: true; value: ValidExpense }
  | { ok: false; errors: Partial<Record<ExpenseField, string>> };

/** Hebrew error copy, shown next to the form. */
export const ERRORS = {
  amount: "הסכום צריך להיות מספר גדול מאפס, עד שתי ספרות אחרי הנקודה, למשל 12.50",
  amountTooBig: "הסכום גדול מדי, המקסימום הוא ₪1,000,000",
  category: "צריך לבחור קטגוריה",
  date: "התאריך לא תקין",
  dateFuture: "התאריך בעתיד",
  note: `ההערה ארוכה מדי (עד ${MAX_NOTE_LENGTH} תווים)`,
} as const;

/** Well-formed amount text -> agorot (any size, may be 0). Undefined if malformed. */
function rawAgorot(raw: string): number | undefined {
  // Currency marks as copied from a bank SMS or receipt: "₪50", "50₪", "50 ש״ח", "ש״ח 50", "50 שקל", "50 NIS".
  const trimmed = raw.replace(/₪|שקלים|שקל|ש["”“״']?ח|NIS|ILS/gi, " ").trim();
  // Thousands separators ("1,234.50", "1,234"): a comma followed by exactly 3 digits groups.
  const grouped = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(trimmed);
  const text = grouped ? trimmed.replace(/,/g, "") : trimmed.replace(",", ".");
  // A leading dot is fine (".5", ",90"): the decimal keypad starts that way.
  const match = /^(?:(\d+)(?:\.(\d{1,2}))?|\.(\d{1,2}))$/.exec(text);
  if (!match) return undefined;
  if (match[3] !== undefined) return Number(match[3].padEnd(2, "0"));
  return Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
}

/** "12.5", "12,50" or "1,234.5" -> agorot. Returns undefined if invalid. */
export function parseAmountToAgorot(raw: string): number | undefined {
  const agorot = rawAgorot(raw);
  if (agorot === undefined || agorot <= 0 || agorot > MAX_AMOUNT_AGOROT) return undefined;
  return agorot;
}

/** True when the text is a well-formed amount above the maximum. */
export function isTooBigAmount(raw: string): boolean {
  const agorot = rawAgorot(raw);
  return agorot !== undefined && agorot > MAX_AMOUNT_AGOROT;
}

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

export function isValidDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Today's date (YYYY-MM-DD) in the given time zone. */
export function todayIso(now: Date, timeZone = "Asia/Jerusalem"): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function validateExpense(input: ExpenseInput, now: Date = new Date()): ValidationResult {
  const errors: Partial<Record<ExpenseField, string>> = {};

  const amount = parseAmountToAgorot(input.amount ?? "");
  if (amount === undefined) errors.amount = isTooBigAmount(input.amount ?? "") ? ERRORS.amountTooBig : ERRORS.amount;

  const category = (input.category ?? "").trim();
  if (!isCategory(category)) errors.category = ERRORS.category;

  const date = (input.date ?? "").trim() || todayIso(now);
  if (!isValidDate(date)) errors.date = ERRORS.date;
  else if (date > todayIso(now)) errors.date = ERRORS.dateFuture;

  const note = (input.note ?? "").trim();
  if (note.length > MAX_NOTE_LENGTH) errors.note = ERRORS.note;

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { amount: amount!, category: category as Category, note, date } };
}

export type AddResult = { ok: true; expense: Expense } | { ok: false; errors: Partial<Record<ExpenseField, string>> };

/** Validate and save one expense, paid by the signed-in user. */
export async function addExpense(
  db: Db,
  paidBy: string,
  input: ExpenseInput,
  now: Date = new Date(),
  source: ExpenseSource = "manual",
  id = "",
): Promise<AddResult> {
  const result = validateExpense(input, now);
  if (!result.ok) return result;
  const repo = db.repo<Expense>("expenses");
  const data = { ...result.value, paidBy, createdAt: now.toISOString(), source };
  // A given id is the one of an expense deleted meanwhile: reusing it makes the other person's undo refuse.
  let expense: Expense;
  if (id) {
    await repo.set(id, data);
    expense = { id, ...data };
  } else {
    expense = await repo.create(data);
  }
  await recordEvent(
    db,
    { section: "expenses", action: "add", entityId: expense.id, label: expenseLabel(expense), actor: paidBy, source: sourceName(source) },
    now,
  );
  return { ok: true, expense };
}

export type SaveResult =
  | { ok: true; expense: Expense }
  | { ok: false; notFound: true }
  | { ok: false; errors: Partial<Record<ExpenseField, string>> };

/** All expenses of a month (YYYY-MM), unsorted. */
export async function listMonthExpenses(db: Db, month: string): Promise<Expense[]> {
  return db.repo<Expense>("expenses").list({
    where: [
      { field: "date", op: ">=", value: `${month}-01` },
      { field: "date", op: "<=", value: `${month}-31` },
    ],
  });
}

export async function getExpense(db: Db, id: string): Promise<Expense | undefined> {
  return db.repo<Expense>("expenses").get(id);
}

/**
 * Fields the person did not touch (still equal to what the form loaded) keep the stored value, so a change
 * the other person saved meanwhile is not overwritten. Without `loaded` every field counts as touched.
 */
export function keepUntouched(before: Expense, input: ExpenseInput, loaded?: ExpenseInput): ExpenseInput {
  if (!loaded) return input;
  const stored: Record<ExpenseField, string> = {
    amount: String(before.amount / 100),
    category: before.category,
    note: before.note,
    date: before.date,
  };
  const out: ExpenseInput = { ...input };
  for (const k of ["amount", "category", "note", "date"] as const) {
    if (loaded[k] !== undefined && input[k] === loaded[k]) out[k] = stored[k];
  }
  return out;
}

/** Validate and change an expense. Who paid changes only when `paidBy` is given; creation time never does. */
export async function updateExpense(
  db: Db,
  id: string,
  input: ExpenseInput,
  now: Date = new Date(),
  actor = "",
  paidBy = "",
  loaded?: ExpenseInput,
): Promise<SaveResult> {
  const repo = db.repo<Expense>("expenses");
  const before = await repo.get(id);
  if (!before) return { ok: false, notFound: true };
  const result = validateExpense(keepUntouched(before, input, loaded), now);
  if (!result.ok) return result;
  const patch = paidBy ? { ...result.value, paidBy } : result.value;
  await repo.update(id, patch);
  const after = { ...before, ...patch };
  const changes = expenseChanges(before, after);
  if (changes.length > 0) {
    await recordEvent(
      db,
      { section: "expenses", action: "edit", entityId: id, label: expenseLabel(after), changes, actor, source: "ידני" },
      now,
    );
  }
  return { ok: true, expense: after };
}

/** Delete an expense and return what was deleted (undefined if it was already gone). `actor` (email) goes to the audit log. */
export async function deleteExpense(db: Db, id: string, actor = "", now: Date = new Date()): Promise<Expense | undefined> {
  const repo = db.repo<Expense>("expenses");
  const before = await repo.get(id);
  await repo.delete(id);
  if (before) {
    await recordEvent(
      db,
      { section: "expenses", action: "delete", entityId: id, label: expenseLabel(before), actor, source: "ידני" },
      now,
    );
  }
  return before;
}

/** An expense read back from untrusted input (the undo toast). Undefined when anything is off. */
export function parseExpense(value: unknown): Expense | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { id, amount, category, note, date, paidBy, createdAt, source } = value as Record<string, unknown>;
  if (typeof id !== "string" || !id || id.includes("/")) return undefined;
  if (typeof amount !== "number" || !Number.isInteger(amount) || amount <= 0 || amount > MAX_AMOUNT_AGOROT) return undefined;
  if (typeof category !== "string" || !isCategory(category)) return undefined;
  if (typeof note !== "string" || note.length > MAX_NOTE_LENGTH) return undefined;
  if (typeof date !== "string" || !isValidDate(date)) return undefined;
  if (typeof paidBy !== "string" || !paidBy) return undefined;
  if (typeof createdAt !== "string") return undefined;
  if (source !== undefined && !(EXPENSE_SOURCES as readonly unknown[]).includes(source)) return undefined;
  return { id, amount, category, note, date, paidBy, createdAt, ...(source ? { source: source as ExpenseSource } : {}) };
}

/** Undo a delete: put the same expense back under the same id. False when the input is bad or the id is in use again. */
export async function restoreExpense(db: Db, value: unknown, actor = "", now: Date = new Date()): Promise<boolean> {
  const expense = parseExpense(value);
  if (!expense) return false;
  const repo = db.repo<Expense>("expenses");
  if (await repo.get(expense.id)) return false;
  const { id, ...data } = expense;
  await repo.set(id, data);
  await recordEvent(
    db,
    { section: "expenses", action: "add", entityId: id, label: expenseLabel(expense), actor, source: "ידני" },
    now,
  );
  return true;
}
