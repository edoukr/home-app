import type { Db } from "@/lib/db";
import { dateText, daysBetween } from "@/lib/dates";
import { todayIso } from "@/lib/expenses";
import { listItems, listItemsWithLastUse, setLastUse, type Item } from "@/lib/inventory";
import {
  daysLeft,
  daysLeftText,
  DAY_MS,
  listUses,
  ratesFor,
  weeklyRateText,
  type Use,
} from "@/lib/inventory-usage";
import { loadSettings, type Settings } from "@/lib/settings";

export type LearnedRow = {
  id: string;
  name: string;
  /** "~1 ליטר בשבוע". Empty while we still learn: the group title says so. */
  rate: string;
  /** The small line: last use and one count, in the right plural. */
  usage: string;
  /** Empty while we still learn. */
  daysLeft: string;
  /** "היום", "אתמול" or DD/MM/YYYY. Empty when never used. */
  lastUse: string;
  /** Uses inside the learning window. */
  uses: number;
};

export type Learned = { known: LearnedRow[]; learning: LearnedRow[] };

/** "שימוש אחד", "3 שימושים". */
export function usesText(n: number): string {
  return n === 1 ? "שימוש אחד" : `${n} שימושים`;
}

/** The small line of a row: "שימוש אחרון: היום · 3 שימושים", "שימוש אחד", or "עוד לא היה שימוש". */
export function usageLine(lastUse: string, uses: number): string {
  if (lastUse) return `שימוש אחרון: ${lastUse} · ${usesText(uses)}`;
  return uses === 0 ? "עוד לא היה שימוש" : usesText(uses);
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
      rate: rate === undefined ? "" : weeklyRateText(rate, item.unit),
      usage: usageLine(lastUse, inWindow),
      daysLeft: rate === undefined ? "" : daysLeftText(daysLeft(item, rate)),
      lastUse,
      uses: inWindow,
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

const SHORT_WEEKDAYS = ["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"];

/** "היום · 08:05", "אתמול · 09:10", "יום ד׳ · 18:30" (within the last week), else "03/12/2026 · 08:05". Asia/Jerusalem, 24h. */
export function useTimeText(at: string, now: Date = new Date()): string {
  const day = todayIso(new Date(at));
  const today = todayIso(now);
  const diff = daysBetween(day, today);
  const when =
    diff >= 2 && diff <= 6
      ? `יום ${SHORT_WEEKDAYS[new Date(`${day}T12:00:00Z`).getUTCDay()]}`
      : dateText(day, today);
  return `${when} · ${timeFormat.format(new Date(at))}`;
}

export type ItemHistory = { name: string; uses: { id: string; text: string }[] };

/** Uses of one item, newest first. Undefined for an unknown item. */
export async function loadItemHistory(db: Db, id: string): Promise<ItemHistory | undefined> {
  const item = (await listItems(db)).find((i) => i.id === id);
  if (!item) return undefined;
  const uses = await listUses(db, id);
  return { name: item.name, uses: uses.map((u) => ({ id: u.id, text: useTimeText(u.at) })) };
}

export type Info = {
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
  // Items load together with settings; only the uses window needs the settings first.
  const [settings, rows] = await Promise.all([loadSettings(db), listItemsWithLastUse(db)]);
  const since = new Date(now.getTime() - settings.windowDays * DAY_MS).toISOString();
  const uses = await db.repo<Use>("inventory-uses").list({ where: [{ field: "at", op: ">=", value: since }] });
  // The last use may be older than the window: it is kept on the item, so no uses are read for it.
  const withLast = [...uses, ...(await olderUses(db, rows, uses))];
  const items = rows.map((r) => r.item);
  return { settings, learned: learnedTable(items, withLast, settings, now), info: { version: versionText() } };
}

/** One use per item with none in the window. An item that does not know its last use yet reads it once and keeps it. */
async function olderUses(db: Db, rows: { item: Item; lastUseAt: string | null }[], uses: Use[]): Promise<Use[]> {
  const seen = new Set(uses.map((u) => u.itemId));
  const out = await Promise.all(
    rows
      .filter((r) => !seen.has(r.item.id))
      .map(async ({ item, lastUseAt }): Promise<Use[]> => {
        let last = lastUseAt;
        if (last === null) {
          last = (await listUses(db, item.id))[0]?.at ?? "";
          await setLastUse(db, item.id, last);
        }
        return last ? [{ id: "", itemId: item.id, at: last }] : [];
      }),
  );
  return out.flat();
}
