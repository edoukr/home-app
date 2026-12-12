/** What a screen looks like while it loads, so a tap answers at once in the right room color. */

import { ROOMS } from "./room-tabs";

export type Paint = "ochre" | "sage" | "sky" | "rose" | "lilac";

export type RouteLook =
  | { kind: "home" }
  /** `paint` is null for screens outside the rooms; `back` is true when the screen has a back link. */
  | { kind: "room"; paint: Paint | null; back: boolean };

/** The band color of every screen under a top folder. */
const PAINT: Record<string, Paint> = {
  expenses: "ochre",
  inventory: "sage",
  meals: "sage",
  projects: "rose",
  "smart-home": "lilac",
  settings: "sky",
  chores: "rose",
  "house-book": "rose",
};

/** The screens the bottom bar opens (each room's first tab): they start with the band, no back link above it. */
const ROOM_ROOTS = new Set<string>(Object.values(ROOMS).map((r) => r.tabs[0].href));

export function routeLook(path: string): RouteLook {
  const pathname = path.split(/[?#]/)[0].replace(/(.)\/$/, "$1");
  if (pathname === "/") return { kind: "home" };
  const folder = pathname.split("/")[1];
  return { kind: "room", paint: PAINT[folder] ?? null, back: !ROOM_ROOTS.has(pathname) };
}
