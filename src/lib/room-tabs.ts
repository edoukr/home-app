import { withFrom } from "./nav";
import type { Paint } from "./route-look";

export type RoomTab = {
  key: string;
  label: string;
  /** The tab's page. */
  href: string;
  /**
   * Where the tab's back link and save lead. The room's first tab has none.
   * Tabs are siblings: by default back goes home, not to the other tab.
   */
  from?: string;
};

export type Room = { title: string; paint: Paint; tabs: readonly RoomTab[] };

/** The rooms that have a row of tabs under the band. */
export const ROOMS = {
  kitchen: {
    title: "מטבח",
    paint: "sage",
    tabs: [
      { key: "inventory", label: "מלאי", href: "/inventory" },
      { key: "shopping", label: "קניות", href: "/inventory/shopping", from: "/" },
      { key: "meals", label: "ארוחות", href: "/meals", from: "/" },
    ],
  },
  office: {
    title: "משרד",
    paint: "ochre",
    tabs: [
      { key: "month", label: "החודש", href: "/expenses" },
      { key: "trends", label: "מגמות", href: "/expenses/trends", from: "/" },
      { key: "bills", label: "חשבונות", href: "/expenses/bills", from: "/" },
      // A form: save and ביטול land back in the office.
      { key: "budgets", label: "תקציב", href: "/expenses/budgets", from: "/expenses" },
    ],
  },
  service: {
    title: "שירות",
    paint: "rose",
    tabs: [
      { key: "today", label: "היום", href: "/chores" },
      { key: "all", label: "כל המטלות", href: "/chores/all", from: "/" },
      { key: "projects", label: "פרויקטים", href: "/projects", from: "/" },
      { key: "book", label: "ספר הבית", href: "/house-book", from: "/" },
    ],
  },
} as const satisfies Record<string, Room>;

export type RoomKey = keyof typeof ROOMS;

/** The tab keys of one room, e.g. RoomTabKey<"kitchen"> is "inventory" | "shopping" | "meals". */
export type RoomTabKey<R extends RoomKey> = (typeof ROOMS)[R]["tabs"][number]["key"];

/** Where tapping `tab` goes. */
export function tabTarget(tab: RoomTab): string {
  return tab.from ? withFrom(tab.href, tab.from) : tab.href;
}

/** The room and tab whose page is `path`, or null when `path` is not a tab page. */
export function tabAt(path: string): { room: RoomKey; tab: string } | null {
  const pathname = path.split(/[?#]/)[0].replace(/(.)\/$/, "$1");
  for (const room of Object.keys(ROOMS) as RoomKey[]) {
    const tab = (ROOMS[room].tabs as readonly RoomTab[]).find((t) => t.href === pathname);
    if (tab) return { room, tab: tab.key };
  }
  return null;
}

/**
 * True when leaving tab page `pathname` for `target` stays in the same room (budget form "ביטול" to the month).
 * Tabs replace each other, so this leaves by replace too: no extra history step for back to loop through.
 */
export function leavesTabByReplace(pathname: string, target: string): boolean {
  const here = tabAt(pathname);
  const there = tabAt(target);
  return here !== null && there !== null && here.room === there.room;
}
