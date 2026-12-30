import type { Db } from "@/lib/db";
import { countPending } from "@/lib/bank-inbox";
import { pendingLine } from "@/lib/manage";
import { withFrom } from "@/lib/nav";
import { listAccounts } from "@/lib/gmail-accounts";
import { buildConnections, loadRuns, settleGmail, type ConnectionLine } from "@/lib/sync-history";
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
    // Only the token's owner can renew it: the other person is told whose it is, with no link.
    if (expired && me && c.account && c.account !== me) return { text: `הרייזאפ של ${accountLabel(c.account)} פג`, href: "/settings" };
    return { text: expired ? "חיבור רייזאפ פג" : "עדכון רייזאפ נכשל", href: "/settings/riseup" };
  }
  if (c.account !== me) {
    const who = accountLabel(c.account);
    return { text: expired ? `המייל של ${who} מנותק` : `עדכון המייל של ${who} נכשל`, href: "/settings" };
  }
  return expired ? { text: "חיבור המייל פג", href: "/settings/gmail" } : { text: "עדכון המייל נכשל", href: "/settings/syncs" };
}

/** What home shows next to ניהול: broken connections first, then bank items waiting. [] = nothing. */
export async function loadAdminBadge(db: Db, me = "", now: Date = new Date()): Promise<BadgePart[]> {
  const [runs, pending, accounts] = await Promise.all([loadRuns(db), countPending(db), listAccounts(db)]);
  const parts = settleGmail(buildConnections(runs, now), accounts, now)
    .filter((c) => c.streak)
    .map((c) => failingBadge(c, me));
  if (pending > 0) parts.push({ text: pendingLine(pending), href: withFrom("/expenses/inbox", "/") });
  return [...new Map(parts.map((p) => [p.text, p])).values()].slice(0, 2);
}
