import type { Db } from "@/lib/db";
import type { Item } from "@/lib/inventory";
import { DEFAULT_UNIT, stepFor, withUnit, type Unit } from "@/lib/units";

/** Defaults for the settings page: see `src/lib/settings.ts`. */
/** An item that runs out within this many days goes on the shopping list. */
export const DEFAULT_SOON_DAYS = 3;
/** Only uses from the last N days count towards the rate. */
export const WINDOW_DAYS = 60;
/** Fewer uses than this and we do not know the rate yet. */
export const MIN_USES = 2;
/** The first and last use must be at least this many days apart, or two taps in one hour read as a daily rate. */
export const MIN_SPAN_DAYS = 1;

export const USES_COLLECTION = "inventory-uses";
const COLLECTION = USES_COLLECTION;
export const DAY_MS = 86_400_000;

/** One "−" tap on an item. */
export type Use = { id: string; itemId: string; at: string; kind?: "out"; /** "נגמר" on an item that was not on the list yet. */ surprise?: boolean };
/** Uses per day, by item id. Items without a rate are missing. */
export type Rates = Record<string, number>;

const number = new Intl.NumberFormat("he-IL", { maximumSignificantDigits: 2 });

export async function logUse(db: Db, itemId: string, now: Date = new Date()): Promise<void> {
  await db.repo<Use>(COLLECTION).create({ itemId, at: now.toISOString() });
}

/** One use for an item that went to "נגמר" (not from a "−" tap). */
export async function logOutUse(db: Db, itemId: string, now: Date = new Date(), surprise = false): Promise<void> {
  await db.repo<Use>(COLLECTION).create({ itemId, at: now.toISOString(), kind: "out", ...(surprise ? { surprise: true } : {}) });
}

/** Undo of "נגמר": remove the latest use that came from it. "−" uses stay. */
export async function removeOutUse(db: Db, itemId: string): Promise<void> {
  const repo = db.repo<Use>(COLLECTION);
  const uses = await repo.list({ where: [{ field: "itemId", op: "==", value: itemId }] });
  const last = uses.filter((u) => u.kind === "out").sort((a, b) => b.at.localeCompare(a.at))[0];
  if (last) await repo.delete(last.id);
}

export async function deleteUses(db: Db, itemId: string): Promise<void> {
  const repo = db.repo<Use>(COLLECTION);
  const uses = await repo.list({ where: [{ field: "itemId", op: "==", value: itemId }] });
  await Promise.all(uses.map((u) => repo.delete(u.id)));
}

/** Uses per day for each item with at least MIN_USES uses in the window. */
export function ratesFor(
  uses: readonly Pick<Use, "itemId" | "at">[],
  now: Date,
  windowDays: number = WINDOW_DAYS,
): Rates {
  const from = now.getTime() - windowDays * DAY_MS;
  const byItem = new Map<string, number[]>();
  for (const u of uses) {
    const t = Date.parse(u.at);
    if (t < from || t > now.getTime()) continue;
    byItem.set(u.itemId, [...(byItem.get(u.itemId) ?? []), t]);
  }
  const rates: Rates = {};
  for (const [id, times] of byItem) {
    if (times.length < MIN_USES) continue;
    if ((Math.max(...times) - Math.min(...times)) / DAY_MS < MIN_SPAN_DAYS) continue;
    const days = Math.max(1,(now.getTime() - Math.min(...times)) / DAY_MS);
    rates[id] = times.length / days;
  }
  return rates;
}

export async function loadRates(db: Db, now: Date = new Date(), windowDays: number = WINDOW_DAYS): Promise<Rates> {
  const since = new Date(now.getTime() - windowDays * DAY_MS).toISOString();
  const uses = await db.repo<Use>(COLLECTION).list({ where: [{ field: "at", op: ">=", value: since }] });
  return ratesFor(uses, now, windowDays);
}

/** Every use of one item, newest first. */
export async function listUses(db: Db, itemId: string): Promise<Use[]> {
  const uses = await db.repo<Use>(COLLECTION).list({ where: [{ field: "itemId", op: "==", value: itemId }] });
  return uses.sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
}

/** The rate of one item: reads only its own uses, not every item's. */
export async function loadItemRate(
  db: Db,
  itemId: string,
  now: Date = new Date(),
  windowDays: number = WINDOW_DAYS,
): Promise<number | undefined> {
  return ratesFor(await listUses(db, itemId), now, windowDays)[itemId];
}

type Counted = Pick<Item, "amount"> & { unit?: Unit };

/** Units per day: one use is one step of the unit. */
export function unitsPerDay(unit: Unit | undefined, rate: number): number {
  return rate * stepFor(unit ?? DEFAULT_UNIT);
}

/** Days until it runs out at this rate (uses per day). */
export function daysLeft(item: Counted, rate: number): number {
  return item.amount / unitsPerDay(item.unit, rate);
}

/** True only when we know the rate and it runs out within `soonDays`. */
export function runsOutSoon(item: Counted, rate: number | undefined, soonDays: number = DEFAULT_SOON_DAYS): boolean {
  return rate !== undefined && daysLeft(item, rate) <= soonDays;
}

/** "נגמר היום", "ייגמר מחר", "ייגמר בעוד ~3 ימים". */
export function daysLeftText(days: number): string {
  const n = Math.round(days);
  if (n <= 0) return "נגמר היום";
  if (n === 1) return "ייגמר מחר";
  return `ייגמר בעוד ~${n} ימים`;
}

/** Edit page line: "קצב: ~0.43 ביום / ~3 בשבוע", or a note while we still learn. */
export function rateText(rate: number | undefined, unit: Unit = DEFAULT_UNIT): string {
  if (rate === undefined) return "עוד לומדים כמה מהר זה נגמר";
  const perDay = unitsPerDay(unit, rate);
  return `קצב: ~${withUnit(number.format(perDay), unit)} ביום / ~${withUnit(number.format(perDay * 7), unit)} בשבוע`;
}

/** Settings table: "~1 ליטר בשבוע". */
export function weeklyRateText(rate: number, unit: Unit = DEFAULT_UNIT): string {
  return `~${withUnit(number.format(unitsPerDay(unit, rate) * 7), unit)} בשבוע`;
}
