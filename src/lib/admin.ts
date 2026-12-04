import type { Db } from "@/lib/db";
import { parseAllowlist } from "@/lib/allowlist";
import { countPending } from "@/lib/bank-inbox";
import { buildConnections, loadRuns, type ConnectionLine } from "@/lib/sync-history";

/**
 * Admins see ניהול and its badge. `ADMIN_EMAILS` is a comma-separated list.
 * While it is unset or empty everybody counts as admin (nothing is hidden until it is set).
 */
export function isAdmin(email: string | null | undefined, raw: string | undefined): boolean {
  const admins = parseAllowlist(raw);
  if (admins.size === 0) return true;
  return !!email && admins.has(email.trim().toLowerCase());
}

export function pendingBadge(count: number): string {
  return count === 1 ? "הוצאה אחת לאישור" : `${count} הוצאות לאישור`;
}

/** Short badge text for one failing connection. */
export function failingBadge(c: ConnectionLine): string {
  const expired = c.streak?.result === "expired";
  if (c.source === "riseup") return expired ? "חיבור RiseUp פג" : "עדכון RiseUp נכשל";
  return expired ? "חיבור המייל פג" : "עדכון המייל נכשל";
}

/** What the ניהול link on home says: broken connections first, then bank items waiting. "" = nothing. */
export async function loadAdminBadge(db: Db, now: Date = new Date()): Promise<string> {
  const [runs, pending] = await Promise.all([loadRuns(db), countPending(db)]);
  const parts = buildConnections(runs, now).filter((c) => c.streak).map(failingBadge);
  if (pending > 0) parts.push(pendingBadge(pending));
  return [...new Set(parts)].slice(0, 2).join(" · ");
}
