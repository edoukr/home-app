import { needsBuying, PLACES, suggestions, type Item, type Place } from "@/lib/inventory";
import type { Rates } from "@/lib/inventory-usage";

/** How many names a tile shows before "ועוד". */
export const TILE_NAMES = 3;

/** At home right now: counted items with some left, other items not marked "נגמר". */
export function inStock(item: Item): boolean {
  return item.counted ? item.amount > 0 : item.state !== "out";
}

export type PlaceCount = { place: Place; count: number };
export type NameTile = { count: number; names: string[]; more: number };
export type Dashboard = { places: PlaceCount[]; out: NameTile | null; maybe: NameTile | null };

function nameTile(items: readonly Item[]): NameTile | null {
  if (items.length === 0) return null;
  const names = items.slice(0, TILE_NAMES).map((i) => i.name);
  return { count: items.length, names, more: items.length - names.length };
}

/** The tiles at the top of מלאי. A tile with nothing to show is left out (null, or no places). */
export function buildDashboard(items: readonly Item[], rates: Rates, soonDays: number, now: Date): Dashboard {
  const places = PLACES.map((place) => ({ place, count: items.filter((i) => i.place === place && inStock(i)).length })).filter((p) => p.count > 0);
  return {
    places,
    out: nameTile(items.filter(needsBuying)),
    maybe: nameTile(suggestions(items, rates, soonDays, now)),
  };
}

export type ListFilter = { kind: "out" } | { kind: "place"; place: Place } | null;

/** Read `?show=out` or `?place=מקרר` from the URL. Anything else shows the whole list. */
export function parseFilter(show: string | undefined, place: string | undefined): ListFilter {
  if (show === "out") return { kind: "out" };
  const found = PLACES.find((p) => p === place);
  return found ? { kind: "place", place: found } : null;
}

/** The items the list shows for a tile the user tapped. */
export function applyFilter(items: readonly Item[], filter: ListFilter): Item[] {
  if (!filter) return [...items];
  if (filter.kind === "out") return items.filter(needsBuying);
  return items.filter((i) => i.place === filter.place && inStock(i));
}

/** The href that opens the list filtered the same way. */
export function filterHref(filter: ListFilter): string {
  if (!filter) return "/inventory";
  return filter.kind === "out" ? "/inventory?show=out" : `/inventory?place=${encodeURIComponent(filter.place)}`;
}

/** "ועוד 2" under a tile's names. Empty when all names fit. */
export function moreText(more: number): string {
  return more > 0 ? `ועוד ${more}` : "";
}
