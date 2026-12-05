import type { Db } from "@/lib/db";
import { parseAllowlist } from "@/lib/allowlist";
import { countPending } from "@/lib/bank-inbox";
import { withFrom } from "@/lib/nav";
import { buildConnections, loadRuns, type ConnectionLine } from "@/lib/sync-history";
import { accountLabel } from "@/lib/sync-log";

/**
 * Admins see ניהול and its badge. `ADMIN_EMAILS` is a comma-separated list.
 * While it is unset or empty everybody counts as admin (nothing is hidden until it is set).
 */
export function isAdmin(email: string | null | undefined, raw: string | undefined): boolean {
  const admins = parseAllowlist(raw);
  if (admins.size === 0) return true;
  return !!email && admins.has(email.trim().toLowerCase());
}

/** Where a server check sends someone for an admin-only screen or action. */
export function adminAccess(email: string | null | undefined, raw: string | undefined): "ok" | "login" | "home" {
  if (!email) return "login";
  return isAdmin(email, raw) ? "ok" : "home";
}

export function pendingBadge(count: number): string {
  return count === 1 ? "הוצאה אחת לאישור" : `${count} הוצאות לאישור`;
}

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

/** What home shows next to ניהול: broken connections first, then bank items waiting. [] = nothing. */
export async function loadAdminBadge(db: Db, me = "", now: Date = new Date()): Promise<BadgePart[]> {
  const [runs, pending] = await Promise.all([loadRuns(db), countPending(db)]);
  const parts = buildConnections(runs, now)
    .filter((c) => c.streak)
    .map((c) => failingBadge(c, me));
  if (pending > 0) parts.push({ text: pendingBadge(pending), href: withFrom("/expenses/inbox", "/") });
  return [...new Map(parts.map((p) => [p.text, p])).values()].slice(0, 2);
}
