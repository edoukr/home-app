import { safeFrom, withFrom } from "./nav";

/** One row of a room's settings sheet: a name, an optional small line, and a ← to where it is set. */
export type SettingsRow = { name: string; line?: string; href: string };
export type SettingsGroup = { title: string; rows: readonly SettingsRow[] };

export type SettingsRoomKey = "kitchen" | "office" | "service" | "smart";

const GROUPS: Record<SettingsRoomKey, { title: string; groups: readonly SettingsGroup[]; back: string }> = {
  kitchen: {
    title: "הגדרות המטבח",
    back: "/inventory",
    groups: [
      {
        title: "קניות",
        rows: [
          { name: "מקומות קנייה", href: "/settings/stores" },
          { name: "מתי פריט עולה לרשימה", href: "/settings/shopping" },
        ],
      },
      {
        title: "מלאי",
        rows: [
          { name: "קבלות", line: "מה כל קבלה עדכנה", href: "/inventory/receipts" },
          { name: "מה האפליקציה למדה", line: "כמה מהר נגמרים הפריטים", href: "/settings/learned" },
          { name: "רשימת התחלה", href: "/inventory/starter" },
        ],
      },
    ],
  },
  office: {
    title: "הגדרות המשרד",
    back: "/expenses",
    groups: [
      {
        title: "חיבורים",
        rows: [
          { name: "רייזאפ", href: "/settings/riseup" },
          { name: "מייל", href: "/settings/gmail" },
        ],
      },
      { title: "הוצאות", rows: [{ name: "לאישור מהבנק", href: "/expenses/inbox" }] },
    ],
  },
  service: {
    title: "הגדרות השירות",
    back: "/chores",
    groups: [{ title: "מטלות", rows: [{ name: "הפסקה במטלות", href: "/chores/pause" }] }],
  },
  smart: {
    title: "הגדרות הבית החכם",
    back: "/smart-home",
    groups: [
      {
        title: "עוד",
        rows: [
          { name: "גרפים", href: "/smart-home/graphs" },
          { name: "סרטים וסדרות", href: "/media" },
        ],
      },
    ],
  },
};

/**
 * The sheet behind a room's "⋯": its title and framed groups. Each link comes back to the page
 * that opened the sheet (`from`, a safe path), else to the room's main tab.
 */
export function roomSettings(room: SettingsRoomKey, from?: string | null): { title: string; groups: SettingsGroup[] } {
  const { title, groups } = GROUPS[room];
  const back = safeFrom(from) ?? GROUPS[room].back;
  return {
    title,
    groups: groups.map((g) => ({ ...g, rows: g.rows.map((r) => ({ ...r, href: withFrom(r.href, back) })) })),
  };
}
