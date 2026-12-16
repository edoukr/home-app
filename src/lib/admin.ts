import type { Db } from "@/lib/db";
import { buildConnections, loadRuns, type ConnectionLine } from "@/lib/sync-history";
import { accountLabel } from "@/lib/sync-log";

/** One pill next to ניהול on home. It opens the screen that fixes it. */
export type BadgePart = { text: string; href: string };

/**
 * Badge for one failing connection. `me` is the viewer's first name: another person's mail
 * is named and opens ניהול (only they can reconnect it), never the viewer's own Gmail page.
 */
export function failingBadge(c: ConnectionLine, me = ""): BadgePart {
  const expired = c.streak?.result === "expired";
  if (c.source === "riseup") {
    return { text: expired ? "חיבור רייזאפ פג" : "עדכון רייזאפ נכשל", href: "/settings/riseup" };
  }
  if (c.account !== me) {
    const who = accountLabel(c.account);
    return { text: expired ? `המייל של ${who} מנותק` : `עדכון המייל של ${who} נכשל`, href: "/settings" };
  }
  return expired ? { text: "חיבור המייל פג", href: "/settings/gmail" } : { text: "עדכון המייל נכשל", href: "/settings/syncs" };
}

/** What home shows next to ניהול: broken connections only. Bank items waiting show once, in the strip above the rooms. [] = nothing. */
export async function loadAdminBadge(db: Db, me = "", now: Date = new Date()): Promise<BadgePart[]> {
  const runs = await loadRuns(db);
  const parts = buildConnections(runs, now)
    .filter((c) => c.streak)
    .map((c) => failingBadge(c, me));
  return [...new Map(parts.map((p) => [p.text, p])).values()].slice(0, 2);
}
