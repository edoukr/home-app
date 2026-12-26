import { sourceName } from "@/lib/audit";
import { dateText } from "@/lib/dates";
import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { CATEGORIES, todayIso, type Expense } from "@/lib/expenses";

export type AllFilter = { q?: string; source?: string; category?: string };

export type AllRow = {
  id: string;
  /** "היום", "אתמול" or DD/MM/YYYY. */
  date: string;
  title: string;
  category: string;
  amount: string;
  source: string;
};

export type AllView = {
  rows: AllRow[];
  /** Running total of what is shown. */
  total: string;
  count: number;
  sources: string[];
  categories: readonly string[];
  filter: { q: string; source: string; category: string };
};

export const SOURCE_LABELS = ["ידני", "רייזאפ", "Gmail", "קבלה"] as const;

/** "1,234.5" or "₪12.50" -> "1234.5" / "12.50", to match against an amount. */
function plain(text: string): string {
  return text.replace(/[₪,\s]/g, "");
}

/** Every expense ever, newest first, filtered. No date limit. */
export async function loadAllExpenses(db: Db, filter: AllFilter = {}, now: Date = new Date()): Promise<AllView> {
  const all = await db.repo<Expense>("expenses").list({ orderBy: { field: "date", direction: "desc" } });

  const q = (filter.q ?? "").trim().toLowerCase();
  const digits = plain(q);
  const source = SOURCE_LABELS.find((s) => s === filter.source) ?? "";
  const category = CATEGORIES.find((c) => c === filter.category) ?? "";

  const shown = all
    .filter((e) => {
      if (source && sourceName(e.source) !== source) return false;
      if (category && e.category !== category) return false;
      if (!q) return true;
      const amount = (e.amount / 100).toFixed(2);
      return (
        `${e.note} ${e.category}`.toLowerCase().includes(q) ||
        (digits !== "" && /^[\d.]+$/.test(digits) && (amount.includes(digits) || plain(formatShekel(e.amount)).includes(digits)))
      );
    })
    // Same day: newest saved first.
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt));

  const today = todayIso(now);
  return {
    rows: shown.map((e) => ({
      id: e.id,
      date: dateText(e.date, today),
      title: e.note || e.category,
      category: e.category,
      amount: formatShekel(e.amount),
      source: sourceName(e.source),
    })),
    total: formatShekel(shown.reduce((sum, e) => sum + e.amount, 0)),
    count: shown.length,
    sources: [...SOURCE_LABELS],
    categories: CATEGORIES,
    filter: { q: filter.q ?? "", source, category },
  };
}
