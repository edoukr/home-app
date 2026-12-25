import { safeNext } from "./mcp-oauth";

/** The login path for a signed-out visit: keeps the page (and its query) so sign-in comes back to it. */
export function loginPath(pathname: string, search = ""): string {
  const target = `${pathname}${search}`;
  if (safeNext(target) !== target || pathname === "/" || pathname.startsWith("/login")) return "/login";
  return `/login?next=${encodeURIComponent(target)}`;
}
