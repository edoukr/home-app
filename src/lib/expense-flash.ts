import { formatShekel, monthName, monthOf, monthTitle, parseMonth } from "@/lib/expense-month";
import { parseExpense, type Expense } from "@/lib/expenses";
import { safeFrom } from "@/lib/nav";

/** The toast after saving, deleting or approving. It travels in a short cookie across the redirect. */
export const FLASH_COOKIE = "expense-flash";
export const FLASH_SECONDS = 10;

export type Flash = {
  text: string;
  /** When set, the whole text is a link (the expense is in another month). */
  href?: string;
  /** The deleted expense, for "ביטול". */
  undo?: Expense;
  /** The id of an ignored bank transaction, for "ביטול" (puts it back to pending). */
  unignore?: string;
  /** The ids of several ignored bank transactions, for one "ביטול" that puts them all back. */
  unignoreAll?: string[];
  /** "להוסיף בכל זאת": approve a row the other phone ignored, with what this phone picked. */
  addAnyway?: { id: string; category: string; paidBy: string };
};

/** The month a `from` path shows (`/expenses?month=2026-11`), else the current one. */
export function shownMonth(from: string | null | undefined, today: string): string {
  const raw = (from ?? "").split("?")[1];
  const month = raw ? parseMonth(new URLSearchParams(raw).get("month") ?? undefined) : undefined;
  return month ?? monthOf(today);
}

const FLASH_SCREENS = ["/expenses", "/expenses/bills", "/expenses/inbox"];

/** True when the screen a save/delete returns to (`from`, else the month screen) shows the toast. */
export function flashShownOn(from: string | null | undefined): boolean {
  const path = (from ?? "/expenses").split(/[?#]/)[0].replace(/(.)\/$/, "$1");
  return FLASH_SCREENS.includes(path);
}

/** The month screen for `month`. The current month has no query. */
export function monthHref(month: string, today: string): string {
  return month === monthOf(today) ? "/expenses" : `/expenses?month=${month}`;
}

/** "נשמר · ₪25 אוכל בחוץ", or "נשמר בנובמבר ←" (linked) when it is not in the month on screen. */
export function savedFlash(expense: Expense, from: string | null | undefined, today: string): Flash {
  const month = monthOf(expense.date);
  if (month !== shownMonth(from, today)) {
    return { text: `נשמר ב${monthName(month)} ←`, href: monthHref(month, today) };
  }
  return { text: `נשמר · ${formatShekel(expense.amount)} ${expense.category}` };
}

export function deletedFlash(expense: Expense): Flash {
  return { text: "ההוצאה נמחקה", undo: expense };
}

export function budgetsSavedFlash(): Flash {
  return { text: "התקציב נשמר" };
}

/** "נוספו 3 הוצאות · פברואר 2026 ←". Linked only when they all fall in one month. */
export function approvedFlash(count: number, dates: string[], today: string, held = 0): Flash | undefined {
  const heldText = held === 1 ? "אחת נשארה לבדיקה" : `${held} נשארו לבדיקה`;
  if (count <= 0) return held > 0 ? { text: `לא נוספה הוצאה · ${heldText}` } : undefined;
  const text = (count === 1 ? "נוספה הוצאה אחת" : `נוספו ${count} הוצאות`) + (held > 0 ? ` · ${heldText}` : "");
  const months = new Set(dates.map(monthOf));
  if (months.size !== 1) return { text };
  const [month] = [...months];
  return { text: `${text} · ${monthTitle(month)} ←`, href: monthHref(month, today) };
}

const MAX_BUSINESS_SHOWN = 40;

/** "התעלמנו מקפה · ₪50" with "ביטול" that brings the transaction back. */
export function ignoredFlash(id: string, business: string, amount: string): Flash {
  const name = shortName(business);
  return { text: `התעלמנו מ${startsLatin(name) ? "־" : ""}${isolate(name)} · ${amount}`, unignore: id };
}

/** Bidi isolate marks (FSI ... PDI): the name is its own run, so it never mixes with the text or amount next to it. */
export function isolate(text: string): string {
  return `⁨${text}⁩`;
}

/** A name that starts with a Latin letter or digit needs a maqaf after "מ" ("מ־PAYPAL"). */
export function startsLatin(text: string): boolean {
  return /^[A-Za-z0-9]/.test(text);
}

function shortName(business: string): string {
  const name = business.trim() || "ללא שם";
  return name.length > MAX_BUSINESS_SHOWN ? `${name.slice(0, MAX_BUSINESS_SHOWN)}…` : name;
}

/**
 * A tap on a bank row that was no longer pending (the other phone decided first): say what happened.
 * `tx` is the row as it is now (undefined when it is gone). `expense` is the expense an approved row made, if it still exists.
 */
export function staleFlash(
  action: "approve" | "ignore",
  tx: { id: string; businessName: string; status: string } | undefined,
  expense: { id: string; category: string } | undefined,
  pick: { category: string; paidBy: string },
): Flash {
  if (!tx) return { text: "התנועה כבר לא בתיבה" };
  const name = isolate(shortName(tx.businessName));
  if (tx.status === "ignored") {
    if (action === "ignore") return { text: `${name} כבר סומן ׳התעלם׳` };
    return { text: `${name} כבר סומן ׳התעלם׳ בטלפון השני`, addAnyway: { id: tx.id, ...pick } };
  }
  if (tx.status === "approved") {
    if (!expense) return { text: `${name} כבר נוסף` };
    return { text: `${name} כבר נוסף (${expense.category})`, href: `/expenses/${encodeURIComponent(expense.id)}` };
  }
  return { text: `${name} השתנה בינתיים` };
}

/** The toast when a row cannot become an expense (bad amount or category). */
export function invalidApproveFlash(business: string): Flash {
  return { text: `${isolate(shortName(business))} לא נוספה: הסכום או הקטגוריה לא תקינים` };
}

/** The most ids one "ביטול" carries in the cookie. More than that: the toast has no undo. */
export const MAX_UNDO_IDS = 100;
/** The most characters of ids in the cookie, so it stays well under the browser's 4KB limit after base64. */
export const MAX_UNDO_CHARS = 1800;
const undoChars = (ids: string[]) => ids.reduce((sum, id) => sum + id.length + 3, 0);

/** After ignoring picked rows: one row reads like a single ignore; more read "התעלמנו מ־3 תנועות · ₪120". */
export function ignoredManyFlash(txs: { id: string; businessName: string; amount: number }[]): Flash | undefined {
  if (txs.length === 0) return undefined;
  if (txs.length === 1) return ignoredFlash(txs[0].id, txs[0].businessName, formatShekel(txs[0].amount));
  const total = txs.reduce((sum, tx) => sum + tx.amount, 0);
  const flash: Flash = { text: `התעלמנו מ־${txs.length} תנועות · ${formatShekel(total)}` };
  const ids = txs.map((tx) => tx.id);
  if (ids.length <= MAX_UNDO_IDS && undoChars(ids) <= MAX_UNDO_CHARS) flash.unignoreAll = ids;
  return flash;
}

/** Where to go after a bulk approve: the month when the inbox is empty, else stay and keep sorting. */
export function approvedLanding(flash: Flash | undefined, left: number): string {
  return flash && left === 0 ? "/expenses" : "/expenses/inbox";
}

export function encodeFlash(flash: Flash): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64url");
}

const okUndoId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 200 && !v.includes("/");

/** Read the cookie back. Anything odd gives undefined. */
export function parseFlash(raw: string | null | undefined): Flash | undefined {
  if (!raw) return undefined;
  try {
    const data: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof data !== "object" || data === null) return undefined;
    const { text, href, undo, unignore, unignoreAll, addAnyway } = data as Record<string, unknown>;
    if (typeof text !== "string" || !text || text.length > 200) return undefined;
    const flash: Flash = { text };
    if (href !== undefined) {
      const safe = safeFrom(href);
      if (!safe) return undefined;
      flash.href = safe;
    }
    if (undo !== undefined) {
      const expense = parseExpense(undo);
      if (!expense) return undefined;
      flash.undo = expense;
    }
    if (unignore !== undefined) {
      if (!okUndoId(unignore)) return undefined;
      flash.unignore = unignore;
    }
    if (unignoreAll !== undefined) {
      if (!Array.isArray(unignoreAll) || unignoreAll.length === 0 || unignoreAll.length > MAX_UNDO_IDS) return undefined;
      if (!unignoreAll.every(okUndoId) || undoChars(unignoreAll) > MAX_UNDO_CHARS) return undefined;
      flash.unignoreAll = unignoreAll;
    }
    if (addAnyway !== undefined) {
      if (typeof addAnyway !== "object" || addAnyway === null) return undefined;
      const { id, category, paidBy } = addAnyway as Record<string, unknown>;
      if (!okUndoId(id) || typeof category !== "string" || category.length > 50) return undefined;
      if (typeof paidBy !== "string" || paidBy.length > 200) return undefined;
      flash.addAnyway = { id, category, paidBy };
    }
    return flash;
  } catch {
    return undefined;
  }
}
