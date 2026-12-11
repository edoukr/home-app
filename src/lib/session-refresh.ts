const SESSION_COOKIE = /^(__Secure-)?authjs\.session-token/;

/**
 * Background requests (link prefetches, the usage beacon) must not roll the session cookie.
 * They can finish after sign-out and would write the deleted cookie back.
 */
export function isBackgroundRequest(pathname: string, headers: Pick<Headers, "get">): boolean {
  if (pathname === "/api/web-metrics") return true;
  return headers.get("next-router-prefetch") !== null || headers.get("purpose") === "prefetch";
}

/** Remove session-cookie writes from a response. Other cookies stay. */
export function stripSessionCookies(res: Response): Response {
  const all = res.headers.getSetCookie();
  if (!all.some((c) => SESSION_COOKIE.test(c))) return res;
  res.headers.delete("set-cookie");
  for (const c of all) if (!SESSION_COOKIE.test(c)) res.headers.append("set-cookie", c);
  return res;
}
