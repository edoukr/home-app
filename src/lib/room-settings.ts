import { withFrom } from "./nav";

/** One row of a room's settings sheet: a name, an optional small line, and a ← to where it is set. */
export type SettingsRow = { name: string; line?: string; href: string };
export type SettingsGroup = { title: string; rows: readonly SettingsRow[] };

export type SettingsRoomKey = "kitchen" | "office" | "service" | "smart";

const BANK_INBOX = "/expenses/inbox";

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
      { title: "הוצאות", rows: [{ name: "לאישור מהבנק", href: BANK_INBOX }] },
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
    groups: [{ title: "עוד", rows: [{ name: "סרטים וסדרות", href: "/media" }] }],
  },
};

/** The sheet behind a room's "⋯": its title and framed groups. Each link comes back to the room. */
export function roomSettings(
  room: SettingsRoomKey,
  opts: { riseup?: boolean } = {},
): { title: string; groups: SettingsGroup[] } {
  const { title, groups, back } = GROUPS[room];
  const riseup = opts.riseup ?? true;
  return {
    title,
    groups: groups
      .map((g) => ({
        ...g,
        // The bank inbox page 404s without RiseUp, so its row is only there when RiseUp is set up.
        rows: g.rows.filter((r) => riseup || r.href !== BANK_INBOX).map((r) => ({ ...r, href: withFrom(r.href, back) })),
      }))
      .filter((g) => g.rows.length > 0),
  };
}
