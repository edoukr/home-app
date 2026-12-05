import type { Db } from "@/lib/db";
import { dateText, formatDate } from "@/lib/dates";
import { monthOf } from "@/lib/expense-month";
import { todayIso, type Expense } from "@/lib/expenses";
import { listItems, lowItems, type Item } from "@/lib/inventory";
import {
  daysLeft,
  daysLeftText,
  DAY_MS,
  listUses,
  ratesFor,
  weeklyRateText,
  type Use,
} from "@/lib/inventory-usage";
import { listProjects } from "@/lib/projects";
import { loadSettings, type Settings } from "@/lib/settings";

export type LearnedRow = {
  id: string;
  name: string;
  /** "~1 ליטר בשבוע", or "עוד לומדים (N שימושים)". */
  rate: string;
  /** Empty while we still learn. */
  daysLeft: string;
  /** "היום", "אתמול" or DD/MM/YYYY. Empty when never used. */
  lastUse: string;
  /** Uses inside the learning window. */
  uses: number;
  /** The small line: "שימוש אחרון: היום · שימוש אחד", or "עוד לא היה שימוש". */
  usage: string;
};

export type Learned = { known: LearnedRow[]; learning: LearnedRow[] };

/** "שימוש אחד", "3 שימושים". */
export function usesText(n: number): string {
  return n === 1 ? "שימוש אחד" : `${n} שימושים`;
}

/** One count and the last use: "שימוש אחרון: היום · שימוש אחד". Never used: "עוד לא היה שימוש". */
export function usageText(lastUse: string, uses: number): string {
  if (uses === 0) return lastUse ? `שימוש אחרון: ${lastUse}` : "עוד לא היה שימוש";
  return lastUse ? `שימוש אחרון: ${lastUse} · ${usesText(uses)}` : usesText(uses);
}

/** "עוד לומדים (2 שימושים)". */
export function learningText(n: number): string {
  return `עוד לומדים (${usesText(n)})`;
}

/** Inventory items split into the ones with a rate (soonest to run out first) and the ones still learning. */
export function learnedTable(
  items: readonly Item[],
  uses: readonly Pick<Use, "itemId" | "at">[],
  settings: Settings,
  now: Date,
): Learned {
  const from = now.getTime() - settings.windowDays * DAY_MS;
  const rates = ratesFor(uses, now, settings.windowDays);
  const today = todayIso(now);
  const rows = items.map((item) => {
    const mine = uses.filter((u) => u.itemId === item.id);
    const inWindow = mine.filter((u) => Date.parse(u.at) >= from && Date.parse(u.at) <= now.getTime()).length;
    const last = mine.map((u) => u.at).sort().at(-1);
    const rate = rates[item.id];
    const lastUse = last === undefined ? "" : dateText(todayIso(new Date(last)), today);
    const row: LearnedRow = {
      id: item.id,
      name: item.name,
      rate: rate === undefined ? learningText(inWindow) : weeklyRateText(rate, item.unit),
      daysLeft: rate === undefined ? "" : daysLeftText(daysLeft(item, rate)),
      lastUse,
      uses: inWindow,
      usage: usageText(lastUse, inWindow),
    };
    return { row, days: rate === undefined ? undefined : daysLeft(item, rate) };
  });
  const byName = (a: LearnedRow, b: LearnedRow) => a.name.localeCompare(b.name, "he") || a.id.localeCompare(b.id);
  const known = rows
    .filter((r) => r.days !== undefined)
    .sort((a, b) => a.days! - b.days! || byName(a.row, b.row))
    .map((r) => r.row);
  const learning = rows.filter((r) => r.days === undefined).map((r) => r.row).sort(byName);
  return { known, learning };
}

const timeFormat = new Intl.DateTimeFormat("he-IL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Jerusalem",
});

/** "03/12/2026 · 08:05" in Asia/Jerusalem, 24h. */
export function useTimeText(at: string): string {
  return `${formatDate(todayIso(new Date(at)))} · ${timeFormat.format(new Date(at))}`;
}

export type ItemHistory = { name: string; uses: { id: string; text: string }[] };

/** Uses of one item, newest first. Undefined for an unknown item. */
export async function loadItemHistory(db: Db, id: string): Promise<ItemHistory | undefined> {
  const item = (await listItems(db)).find((i) => i.id === id);
  if (!item) return undefined;
  const uses = await listUses(db, id);
  return { name: item.name, uses: uses.map((u) => ({ id: u.id, text: useTimeText(u.at) })) };
}

export type Counts = { monthExpenses: number; totalExpenses: number; items: number; toBuy: number; projects: number };

export type Info = {
  counts: Counts;
  /** Cloud Run revision, or "מקומי" when not on Cloud Run. */
  version: string;
};

export const LOCAL_VERSION = "מקומי";

export function versionText(env: Record<string, string | undefined> = process.env): string {
  return env.K_REVISION || LOCAL_VERSION;
}

export type SettingsPageData = { settings: Settings; learned: Learned; info: Info };

/** Everything the settings page shows. */
export async function loadSettingsPage(db: Db, now: Date = new Date()): Promise<SettingsPageData> {
  const settings = await loadSettings(db);
  const since = new Date(now.getTime() - settings.windowDays * DAY_MS).toISOString();
  const [items, uses, expenses, projects] = await Promise.all([
    listItems(db),
    db.repo<Use>("inventory-uses").list({ where: [{ field: "at", op: ">=", value: since }] }),
    db.repo<Expense>("expenses").list(),
    listProjects(db),
  ]);
  const month = monthOf(todayIso(now));
  // The last use may be older than the window: ask for it per item only when the window has none.
  const withLast = await withOlderUses(db, items, uses);
  return {
    settings,
    learned: learnedTable(items, withLast, settings, now),
    info: {
      counts: {
        monthExpenses: expenses.filter((e) => e.date.startsWith(month)).length,
        totalExpenses: expenses.length,
        items: items.length,
        toBuy: lowItems(items).length,
        projects: projects.length,
      },
      version: versionText(),
    },
  };
}

async function withOlderUses(db: Db, items: readonly Item[], uses: Use[]): Promise<Use[]> {
  const seen = new Set(uses.map((u) => u.itemId));
  const older = await Promise.all(items.filter((i) => !seen.has(i.id)).map((i) => listUses(db, i.id)));
  return [...uses, ...older.flatMap((u) => u.slice(0, 1))];
}
