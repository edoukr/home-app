const PUBLIC_PREFIXES = ["/login", "/api/auth", "/api/health", "/api/riseup/sync", "/api/mail/ingest", "/api/mail/senders"];

/** Paths reachable without a session. Everything else needs login. */
export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
