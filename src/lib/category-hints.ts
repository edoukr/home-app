import { shiftDay } from "@/lib/dates";
import type { Db } from "@/lib/db";
import type { Expense } from "@/lib/expenses";

/** Pre-selected when there is no history yet. */
export const DEFAULT_CATEGORY = "מכולת";
/** How many common categories are shown first. */
export const TOP_COUNT = 3;
/** Days of history used to find the common categories. */
export const TOP_DAYS = 30;
/** Days of history searched for a matching note. */
export const NOTE_DAYS = 90;

/** Days of history used to find the most used notes. */
export const RECENT_DAYS = 60;
/** How many recent-note chips are shown. */
export const RECENT_COUNT = 4;

export type Hint = Pick<Expense, "category" | "note" | "date">;

export type CategoryHints = {
  /** All categories: the most used (last 30 days) first, the rest in the usual order. */
  ordered: string[];
  /** The most used category, or "" with no history. */
  preselect: string;
  /** Past notes with their category, newest first. */
  notes: { note: string; category: string }[];
  /** Most used notes of the last RECENT_DAYS days, each with its latest category. */
  recent: { note: string; category: string }[];
};

const norm = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

/** Expenses of the last NOTE_DAYS days, as small hints for the add form. */
export async function loadHintExpenses(db: Db, today: string): Promise<Hint[]> {
  const rows = await db.repo<Expense>("expenses").list({
    where: [{ field: "date", op: ">=", value: shiftDay(today, -NOTE_DAYS) }],
  });
  return rows.map(({ category, note, date }) => ({ category, note, date }));
}

export function buildCategoryHints(expenses: Hint[], categories: readonly string[], today: string): CategoryHints {
  const since = shiftDay(today, -TOP_DAYS);
  const counts = new Map<string, { n: number; last: string }>();
  for (const e of expenses) {
    if (e.date < since || !categories.includes(e.category)) continue;
    const c = counts.get(e.category) ?? { n: 0, last: "" };
    c.n += 1;
    if (e.date > c.last) c.last = e.date;
    counts.set(e.category, c);
  }
  const top = [...counts.entries()]
    .sort((a, b) => b[1].n - a[1].n || b[1].last.localeCompare(a[1].last))
    .slice(0, TOP_COUNT)
    .map(([name]) => name);
  const ordered = [...top, ...categories.filter((c) => !top.includes(c))];
  const notes = expenses
    .filter((e) => norm(e.note) !== "")
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => ({ note: e.note, category: e.category }));
  return { ordered, preselect: top[0] ?? DEFAULT_CATEGORY, notes, recent: recentNotes(expenses, categories, today) };
}

const tidy = (s: string) => s.trim().replace(/\s+/g, " ");

/** Up to RECENT_COUNT notes used most in the last RECENT_DAYS days; the category is the latest one used. */
export function recentNotes(expenses: Hint[], categories: readonly string[], today: string): CategoryHints["recent"] {
  const since = shiftDay(today, -RECENT_DAYS);
  const groups = new Map<string, { note: string; category: string; n: number; last: string }>();
  for (const e of expenses) {
    const key = norm(e.note);
    if (key === "" || e.date < since || e.date > today || !categories.includes(e.category)) continue;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { note: tidy(e.note), category: e.category, n: 1, last: e.date });
      continue;
    }
    g.n += 1;
    if (e.date > g.last) {
      g.last = e.date;
      g.category = e.category;
      g.note = tidy(e.note);
    }
  }
  return [...groups.values()]
    .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last) || a.note.localeCompare(b.note))
    .slice(0, RECENT_COUNT)
    .map(({ note, category }) => ({ note, category }));
}

/** Category of the newest past expense whose note equals (or starts with) the typed note. */
export function categoryForNote(typed: string, notes: CategoryHints["notes"]): string | undefined {
  const t = norm(typed);
  if (t.length < 2) return undefined;
  const exact = notes.find((n) => norm(n.note) === t);
  if (exact) return exact.category;
  return notes.find((n) => norm(n.note).startsWith(t))?.category;
}
