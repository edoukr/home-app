const PUBLIC_PREFIXES = ["/login", "/privacy", "/api/auth", "/api/health", "/api/riseup/sync", "/api/sync", "/api/telegram", "/api/cron/tick", "/api/media/bridge"];

/** Paths reachable without a session. Everything else needs login. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
