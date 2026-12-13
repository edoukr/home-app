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
export function approvedFlash(count: number, dates: string[], today: string): Flash | undefined {
  if (count <= 0) return undefined;
  const text = count === 1 ? "נוספה הוצאה אחת" : `נוספו ${count} הוצאות`;
  const months = new Set(dates.map(monthOf));
  if (months.size !== 1) return { text };
  const [month] = [...months];
  return { text: `${text} · ${monthTitle(month)} ←`, href: monthHref(month, today) };
}

export function ignoredFlash(): Flash {
  return { text: "התנועה הוסרה מהרשימה" };
}

/** Where to go after a bulk approve: the month when the inbox is empty, else stay and keep sorting. */
export function approvedLanding(flash: Flash | undefined, left: number): string {
  return flash && left === 0 ? "/expenses" : "/expenses/inbox";
}

export function encodeFlash(flash: Flash): string {
  return Buffer.from(JSON.stringify(flash), "utf8").toString("base64url");
}

/** Read the cookie back. Anything odd gives undefined. */
export function parseFlash(raw: string | null | undefined): Flash | undefined {
  if (!raw) return undefined;
  try {
    const data: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (typeof data !== "object" || data === null) return undefined;
    const { text, href, undo } = data as Record<string, unknown>;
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
    return flash;
  } catch {
    return undefined;
  }
}
