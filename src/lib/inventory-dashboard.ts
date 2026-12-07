import { needsBuying, suggestions, type Item } from "@/lib/inventory";
import type { Rates } from "@/lib/inventory-usage";

/** How many names a tile shows before "ועוד". */
export const TILE_NAMES = 3;

export type NameTile = { count: number; names: string[]; more: number };
export type Dashboard = { out: NameTile | null; maybe: NameTile | null };

function nameTile(items: readonly Item[]): NameTile | null {
  if (items.length === 0) return null;
  const names = items.slice(0, TILE_NAMES).map((i) => i.name);
  return { count: items.length, names, more: items.length - names.length };
}

/** The tiles at the top of מלאי. A tile with nothing to show is null. */
export function buildDashboard(items: readonly Item[], rates: Rates, soonDays: number, now: Date, onList?: number): Dashboard {
  const out = nameTile(items.filter(needsBuying));
  // The card is the one summary: it counts every line of the shopping list (meals and one-offs too).
  const total = onList ?? out?.count ?? 0;
  return {
    out: total === 0 ? null : { count: total, names: out?.names ?? [], more: total - (out?.names.length ?? 0) },
    maybe: nameTile(suggestions(items, rates, soonDays, now)),
  };
}

export type ListFilter = { kind: "out" } | null;

/** Read `?show=out` from the URL. Anything else shows the whole list. */
export function parseFilter(show: string | undefined): ListFilter {
  return show === "out" ? { kind: "out" } : null;
}

/** The items the list shows for a tile the user tapped. */
export function applyFilter(items: readonly Item[], filter: ListFilter): Item[] {
  return filter ? items.filter(needsBuying) : [...items];
}

/** The href that opens the list filtered the same way. */
export function filterHref(filter: ListFilter): string {
  return filter ? "/inventory?show=out" : "/inventory";
}

/** "ועוד 2" under a tile's names. Empty when all names fit. */
export function moreText(more: number): string {
  return more > 0 ? `ועוד ${more}` : "";
}
