import type { Db } from "@/lib/db";
import { formatShekel, monthName, monthOf, shiftMonth } from "@/lib/expense-month";
import { listRangeExpenses } from "@/lib/expense-trends";
import type { Expense } from "@/lib/expenses";

/** Bills are expenses in this category. */
export const BILL_CATEGORY = "חשבונות";
/** How many months back we look to learn what is usual. */
export const LOOKBACK_MONTHS = 6;
/** The usual day of the month comes from this many recent months. */
const USUAL_MONTHS = 3;

export type BillKind = { id: string; name: string; words: readonly string[] };

/** The bills we follow, and the words people and banks use for them (Hebrew and English). */
export const BILL_KINDS: readonly BillKind[] = [
  { id: "electric", name: "חשמל", words: ["חשמל", "חברת החשמל", "electric", "electricity", "iec"] },
  { id: "water", name: "מים", words: ["מים", "תאגיד מים", "water"] },
  { id: "arnona", name: "ארנונה", words: ["ארנונה", "arnona", "עירייה", "עיריית"] },
  { id: "building", name: "ועד בית", words: ["ועד בית", "ועד", "vaad"] },
  { id: "gas", name: "גז", words: ["גז", "gas", "סופרגז", "אמישראגז", "פזגז"] },
  { id: "internet", name: "אינטרנט", words: ["אינטרנט", "internet", "סיבים", "בזק", "הוט", "פרטנר", "סלקום"] },
];

/** Hebrew one-letter prefixes: "החשמל", "למים", "בגז". */
const PREFIXES = ["", "ה", "ב", "ל", "ו", "מ", "ש", "כ"];

const padded = (text: string): string => ` ${text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;

/** Which bill a note is about, or undefined. "חשבון החשמל" and "electric bill" both say electric. */
export function billKindOf(note: string): BillKind | undefined {
  const text = padded(note);
  return BILL_KINDS.find((kind) => kind.words.some((w) => PREFIXES.some((p) => text.includes(` ${p}${w} `))));
}

export type BillStatus = "paid" | "missing" | "later";

export type BillRow = {
  id: string;
  name: string;
  status: BillStatus;
  /** Agorot this month, or null. */
  amount: number | null;
  /** Agorot the last time before this month, or null. */
  lastAmount: number | null;
  /** Month (YYYY-MM) of that last time. */
  lastMonth: string | null;
  /** Usual day of the month it is paid (1-31), or null with no history. */
  usualDay: number | null;
  /** The month it was expected (this one, or an older one when it is late). Null when not due. */
  dueMonth: string | null;
  /** Expense ids of this month. */
  expenseIds: string[];
};

type Seen = { month: string; amount: number; day: number; id: string };

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
};

function monthsBetween(a: string, b: string): number {
  return (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
}

/** Bill expenses, grouped by kind. */
function groupBills(expenses: readonly Expense[]): Map<string, Seen[]> {
  const by = new Map<string, Seen[]>();
  for (const e of expenses) {
    if (e.category !== BILL_CATEGORY) continue;
    const kind = billKindOf(e.note);
    if (!kind) continue;
    const seen: Seen = { month: monthOf(e.date), amount: e.amount, day: Number(e.date.slice(8, 10)), id: e.id };
    by.set(kind.id, [...(by.get(kind.id) ?? []), seen]);
  }
  return by;
}

const sum = (list: readonly Seen[]) => list.reduce((total, s) => total + s.amount, 0);

/**
 * One row per bill we know about. A bill that comes every other month (water, arnona)
 * is "later" in the months it is not due, not "missing".
 */
export function buildBills(expenses: readonly Expense[], today: string): BillRow[] {
  const month = monthOf(today);
  const recent = new Set(Array.from({ length: USUAL_MONTHS }, (_, i) => shiftMonth(month, -i)));
  const grouped = groupBills(expenses);
  const rows: BillRow[] = [];
  for (const kind of BILL_KINDS) {
    const seen = (grouped.get(kind.id) ?? []).filter((s) => s.month <= month);
    const now = seen.filter((s) => s.month === month);
    const before = seen.filter((s) => s.month < month);
    if (seen.length === 0) continue;
    const months = [...new Set(before.map((s) => s.month))].sort();
    const lastMonth = months.length > 0 ? months[months.length - 1] : null;
    const lastAmount = lastMonth ? sum(before.filter((s) => s.month === lastMonth)) : null;
    const days = seen.filter((s) => recent.has(s.month)).map((s) => s.day);

    let status: BillStatus = "paid";
    let dueMonth: string | null = month;
    if (now.length === 0) {
      // The usual gap between two bills: 1 month, or 2 for water and arnona.
      const gap = months.length >= 2 ? monthsBetween(months[months.length - 2], months[months.length - 1]) : 1;
      const due = shiftMonth(lastMonth!, gap);
      status = due <= month ? "missing" : "later";
      dueMonth = status === "missing" ? due : null;
    }
    rows.push({
      id: kind.id,
      name: kind.name,
      status,
      amount: now.length > 0 ? sum(now) : null,
      lastAmount,
      lastMonth,
      usualDay: days.length > 0 ? median(days) : null,
      dueMonth,
      expenseIds: now.map((s) => s.id),
    });
  }
  const order: Record<BillStatus, number> = { missing: 0, paid: 1, later: 2 };
  return rows.sort((a, b) => order[a.status] - order[b.status]);
}

export async function loadBills(db: Db, today: string): Promise<BillRow[]> {
  const month = monthOf(today);
  return buildBills(await listRangeExpenses(db, shiftMonth(month, -LOOKBACK_MONTHS), month), today);
}

/** Bills we expect by now and have not seen: past the usual day of the month, or due in an older month. */
export function overdueBills(rows: readonly BillRow[], today: string): BillRow[] {
  const month = monthOf(today);
  const day = Number(today.slice(8, 10));
  return rows.filter((r) => r.status === "missing" && (r.dueMonth! < month || (r.usualDay !== null && day > r.usualDay)));
}

/** "+₪120 (+15%)", "-₪40 (-5%)", "ללא שינוי", or "" when there is nothing to compare. */
export function changeText(amount: number | null, last: number | null): string {
  if (amount === null || last === null) return "";
  const diff = amount - last;
  if (diff === 0) return "ללא שינוי";
  const sign = diff > 0 ? "+" : "-";
  const percent = Math.round((Math.abs(diff) / last) * 100);
  return `${sign}${formatShekel(Math.abs(diff))} (${sign}${percent}%)`;
}

export type BillView = {
  id: string;
  name: string;
  status: BillStatus;
  /** "₪420", "עוד לא הגיע" or "לא החודש". */
  amount: string;
  /** "חודש שעבר ₪380", or the month name when older. */
  last: string;
  change: string;
  /** "בדרך כלל ב-10 לחודש", or "". */
  usual: string;
  /** The first expense of this month (to open it), or "". */
  expenseId: string;
};

export type BillsView = { title: string; summary: string; rows: BillView[] };

export function billsView(rows: readonly BillRow[], today: string): BillsView {
  const month = monthOf(today);
  const prev = shiftMonth(month, -1);
  const due = rows.filter((r) => r.status !== "later");
  const paid = due.filter((r) => r.status === "paid").length;
  const missing = due.length - paid;
  let summary = "";
  if (due.length > 0) summary = missing === 0 ? `כל החשבונות הגיעו (${paid})` : `הגיעו ${paid} מתוך ${due.length}, חסרים ${missing}`;
  return {
    title: `חשבונות ${monthName(month)}`,
    summary,
    rows: rows.map((r) => {
      let last = "";
      if (r.lastAmount !== null) {
        last = r.lastMonth === prev ? `חודש שעבר ${formatShekel(r.lastAmount)}` : `${monthName(r.lastMonth!)} ${formatShekel(r.lastAmount)}`;
      }
      let amount = "לא החודש";
      if (r.amount !== null) amount = formatShekel(r.amount);
      else if (r.status === "missing") amount = "עוד לא הגיע";
      return {
        id: r.id,
        name: r.name,
        status: r.status,
        amount,
        last,
        change: changeText(r.amount, r.lastAmount),
        usual: r.usualDay !== null && r.status !== "later" ? `בדרך כלל ב-${r.usualDay} לחודש` : "",
        expenseId: r.expenseIds[0] ?? "",
      };
    }),
  };
}
