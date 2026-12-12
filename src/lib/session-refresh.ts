const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token/;

/**
 * Only a full page load (or a non-browser call) may roll the session cookie. Background requests
 * (RSC fetches and prefetches, the usage beacon, fetch calls) can finish after sign-out and would
 * write the deleted cookie back. The proxy does not see `_rsc` or the `rsc` header, so this goes by
 * the browser's fetch metadata and Next's `next-url` header.
 */
export function isBackgroundRequest(pathname: string, headers: Pick<Headers, "get">): boolean {
  if (pathname === "/api/web-metrics") return true;
  if (headers.get("next-url") !== null || headers.get("next-router-prefetch") !== null || headers.get("purpose") === "prefetch") return true;
  const dest = headers.get("sec-fetch-dest");
  return dest !== null && dest !== "document";
}

/** Remove session-cookie writes from a response. Other cookies stay. */
export function stripSessionCookies(res: Response): Response {
  const all = res.headers.getSetCookie();
  if (!all.some((c) => SESSION_COOKIE.test(c))) return res;
  res.headers.delete("set-cookie");
  for (const c of all) if (!SESSION_COOKIE.test(c)) res.headers.append("set-cookie", c);
  return res;
}
