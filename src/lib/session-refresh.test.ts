import { describe, expect, it } from "vitest";
import { isBackgroundRequest, stripSessionCookies } from "./session-refresh";

const h = (o: Record<string, string> = {}) => new Headers(o);

describe("isBackgroundRequest", () => {
  it.each([
    ["/api/web-metrics", {}, true],
    ["/settings/audit", { "next-router-prefetch": "1" }, true],
    ["/privacy", { purpose: "prefetch" }, true],
    ["/settings/syncs", { "next-url": "/settings" }, true],
    ["/settings", { "sec-fetch-dest": "empty" }, true],
    ["/settings", { "sec-fetch-dest": "document" }, false],
    ["/settings", {}, false],
    ["/settings", { purpose: "navigate" }, false],
  ])("%s %j -> %s", (path, headers, want) => {
    expect(isBackgroundRequest(path, h(headers))).toBe(want);
  });
});

describe("stripSessionCookies", () => {
  it("returns the response as is when no session cookie", () => {
    const res = new Response(null, { headers: { "set-cookie": "a=1; Path=/" } });
    expect(stripSessionCookies(res).headers.getSetCookie()).toEqual(["a=1; Path=/"]);
  });
  it("removes session cookies (plain, secure, chunked) and keeps others", () => {
    const res = new Response(null);
    res.headers.append("set-cookie", "authjs.session-token=x; Path=/");
    res.headers.append("set-cookie", "__Secure-authjs.session-token.0=y; Path=/");
    res.headers.append("set-cookie", "other=1; Path=/");
    expect(stripSessionCookies(res).headers.getSetCookie()).toEqual(["other=1; Path=/"]);
  });
  it("handles no cookies", () => {
    expect(stripSessionCookies(new Response(null)).headers.getSetCookie()).toEqual([]);
  });
});
