import { describe, expect, it, vi } from "vitest";
import { makeState } from "./gmail-crypto";
import {
  authBase,
  checkCallback,
  exchangeCode,
  gmailAddress,
  gmailBase,
  oauthConfigured,
  redirectUri,
  refreshAccess,
  revokeToken,
  returnUrl,
  startConnect,
  tokenBase,
} from "./gmail-oauth";

const env = { AUTH_SECRET: "s", AUTH_GOOGLE_ID: "cid", AUTH_GOOGLE_SECRET: "csec", ALLOWED_EMAILS: "me@x.com,you@x.com", AUTH_URL: "https://app.example/path" };
const now = new Date("2026-12-04T10:00:00Z");
const json = (body: unknown, ok = true) => vi.fn(async () => ({ ok, json: async () => body }) as Response);

describe("bases", () => {
  it("default to Google and can be overridden", () => {
    expect([authBase({}), tokenBase({}), gmailBase({})]).toEqual(["https://accounts.google.com", "https://oauth2.googleapis.com", "https://gmail.googleapis.com"]);
    expect([authBase({ GOOGLE_AUTH_BASE: " http://a " }), tokenBase({ GOOGLE_TOKEN_BASE: "http://b" }), gmailBase({ GMAIL_API_BASE: "http://c" })]).toEqual(["http://a", "http://b", "http://c"]);
  });
  it("oauthConfigured needs id, secret and AUTH_SECRET", () => {
    expect(oauthConfigured(env)).toBe(true);
    expect(oauthConfigured({ ...env, AUTH_GOOGLE_ID: "" })).toBe(false);
    process.env.AUTH_SECRET = "";
    expect(oauthConfigured()).toBe(false);
    delete process.env.AUTH_SECRET;
  });
  it("redirectUri uses the public origin", () => {
    expect(redirectUri("http://0.0.0.0:8080", env)).toBe("https://app.example/api/gmail/callback");
    expect(redirectUri("http://localhost:3100", {})).toBe("http://localhost:3100/api/gmail/callback");
  });
});

describe("startConnect", () => {
  it("builds the Google URL with offline access, consent, login hint and state", () => {
    const start = startConnect("Me@x.com", "http://x", env, now)!;
    const url = new URL(start.url);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "cid",
      redirect_uri: "https://app.example/api/gmail/callback",
      response_type: "code",
      scope: "https://www.googleapis.com/auth/gmail.readonly",
      access_type: "offline",
      prompt: "consent",
      login_hint: "Me@x.com",
    });
    expect(checkCallback({ email: "me@x.com", state: url.searchParams.get("state"), cookieNonce: start.nonce }, env, now)).toEqual({ email: "me@x.com", from: null });
  });
  it("only for allowlisted, signed-in users and a configured app", () => {
    expect(startConnect(null, "http://x", env)).toBeUndefined();
    expect(startConnect("evil@x.com", "http://x", env)).toBeUndefined();
    expect(startConnect("me@x.com", "http://x", { ...env, AUTH_GOOGLE_ID: "" })).toBeUndefined();
  });
  it("uses process.env and the clock by default", () => {
    Object.assign(process.env, env);
    const start = startConnect("me@x.com", "http://x");
    for (const k of Object.keys(env)) delete process.env[k];
    expect(start?.url).toContain("client_id=cid");
  });
});

describe("checkCallback", () => {
  const good = () => {
    const nonce = "n1";
    return { nonce, state: makeState({ email: "me@x.com", nonce, expires: now.getTime() + 1000 }, env) };
  };
  it("accepts matching session, state and cookie", () => {
    const { nonce, state } = good();
    expect(checkCallback({ email: "ME@x.com", state, cookieNonce: nonce }, env, now)).toEqual({ email: "me@x.com", from: null });
  });
  it("reads process.env and the clock by default", () => {
    Object.assign(process.env, env);
    const state = makeState({ email: "me@x.com", nonce: "n", expires: Date.now() + 60_000 }, env);
    const out = checkCallback({ email: "me@x.com", state, cookieNonce: "n" });
    for (const k of Object.keys(env)) delete process.env[k];
    expect(out).toEqual({ email: "me@x.com", from: null });
  });
  it("rejects a missing cookie, another session, another nonce, bad state and removed users", () => {
    const { nonce, state } = good();
    expect(checkCallback({ email: "me@x.com", state, cookieNonce: undefined }, env, now)).toBeUndefined();
    expect(checkCallback({ email: null, state, cookieNonce: nonce }, env, now)).toBeUndefined();
    expect(checkCallback({ email: "you@x.com", state, cookieNonce: nonce }, env, now)).toBeUndefined();
    expect(checkCallback({ email: "me@x.com", state, cookieNonce: "other" }, env, now)).toBeUndefined();
    expect(checkCallback({ email: "me@x.com", state: "junk", cookieNonce: nonce }, env, now)).toBeUndefined();
    expect(checkCallback({ email: "me@x.com", state, cookieNonce: nonce }, { ...env, ALLOWED_EMAILS: "you@x.com" }, now)).toBeUndefined();
  });
});

describe("from through the state", () => {
  it("carries a safe from to the callback and drops an unsafe one", () => {
    const go = (from: unknown) => {
      const start = startConnect("me@x.com", "http://x", env, now, from)!;
      const state = new URL(start.url).searchParams.get("state");
      return checkCallback({ email: "me@x.com", state, cookieNonce: start.nonce }, env, now);
    };
    expect(go("/")).toEqual({ email: "me@x.com", from: "/" });
    expect(go("//evil.com")).toEqual({ email: "me@x.com", from: null });
    expect(go("https://evil.com")).toEqual({ email: "me@x.com", from: null });
    expect(go(undefined)).toEqual({ email: "me@x.com", from: null });
  });
});

describe("returnUrl", () => {
  it("goes to the Gmail page without a safe from, else back with the result", () => {
    expect(returnUrl(null, "connected")).toBe("/settings/gmail?msg=connected");
    expect(returnUrl("//evil.com", "failed")).toBe("/settings/gmail?msg=failed");
    expect(returnUrl("/", "connected")).toBe("/?gmail=connected");
    expect(returnUrl("/a?b=1#x", "denied")).toBe("/a?b=1&gmail=denied#x");
    expect(returnUrl("/a?b=1", "denied")).toBe("/a?b=1&gmail=denied");
  });
});

describe("exchangeCode", () => {
  it("sends the code with the client and returns both tokens", async () => {
    const f = json({ access_token: "a", refresh_token: "r" });
    expect(await exchangeCode("code1", "http://x", env, f)).toEqual({ accessToken: "a", refreshToken: "r" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://oauth2.googleapis.com/token");
    const body = new URLSearchParams(init.body as URLSearchParams);
    expect(Object.fromEntries(body)).toMatchObject({ code: "code1", client_id: "cid", client_secret: "csec", grant_type: "authorization_code" });
  });
  it("is undefined on a failed call, a missing refresh token or a network error", async () => {
    expect(await exchangeCode("c", "http://x", env, json({}, false))).toBeUndefined();
    expect(await exchangeCode("c", "http://x", env, json({ access_token: "a" }))).toBeUndefined();
    expect(await exchangeCode("c", "http://x", env, json({ access_token: "a", refresh_token: "" }))).toBeUndefined();
    expect(await exchangeCode("c", "http://x", env, vi.fn().mockRejectedValue(new Error("down")))).toBeUndefined();
  });
  it("works with an empty environment (calls Google, fails)", async () => {
    expect(await exchangeCode("c", "http://x", {}, json({}, false))).toBeUndefined();
  });
});

describe("refreshAccess", () => {
  it("gets an access token", async () => {
    expect(await refreshAccess("r", env, json({ access_token: "a" }))).toEqual({ ok: true, accessToken: "a" });
  });
  it("tells invalid_grant from other errors", async () => {
    expect(await refreshAccess("r", env, json({ error: "invalid_grant" }, false))).toEqual({ ok: false, reason: "invalid_grant" });
    expect(await refreshAccess("r", env, json({ error: "server_error" }, false))).toEqual({ ok: false, reason: "error" });
    expect(await refreshAccess("r", env, json({}))).toEqual({ ok: false, reason: "error" });
    const noJson = vi.fn(async () => ({ ok: false, json: async () => { throw new Error("x"); } }) as unknown as Response);
    expect(await refreshAccess("r", env, noJson)).toEqual({ ok: false, reason: "error" });
    expect(await refreshAccess("r", env, vi.fn().mockRejectedValue(new Error("down")))).toEqual({ ok: false, reason: "error" });
    expect(await refreshAccess("r", {}, json({}, false))).toEqual({ ok: false, reason: "error" });
  });
});

describe("revokeToken", () => {
  it("posts the token", async () => {
    const f = json({});
    expect(await revokeToken("r", env, f)).toBe(true);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe("https://oauth2.googleapis.com/revoke");
  });
  it("is false when Google says no or is down", async () => {
    expect(await revokeToken("r", env, json({}, false))).toBe(false);
    expect(await revokeToken("r", env, vi.fn().mockRejectedValue(new Error("down")))).toBe(false);
  });
});

describe("gmailAddress", () => {
  it("lowercases the profile address", async () => {
    const f = json({ emailAddress: "Me@Gmail.com" });
    expect(await gmailAddress("tok", env, f)).toBe("me@gmail.com");
    expect((f.mock.calls[0] as unknown as [string, RequestInit])[1].headers).toEqual({ authorization: "Bearer tok" });
  });
  it("is undefined on any problem", async () => {
    expect(await gmailAddress("t", env, json({}, false))).toBeUndefined();
    expect(await gmailAddress("t", env, json({ emailAddress: "" }))).toBeUndefined();
    expect(await gmailAddress("t", env, json({ emailAddress: 5 }))).toBeUndefined();
    expect(await gmailAddress("t", env, vi.fn().mockRejectedValue(new Error("down")))).toBeUndefined();
  });
});
