import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import {
  ACCESS_TTL_S,
  AUTHORIZE_ERRORS,
  CODE_TTL_MS,
  REDIRECT_URIS,
  REFRESH_TTL_MS,
  approve,
  authServerMetadata,
  denyUrl,
  exchangeToken,
  formFields,
  newSecret,
  parseAuthorizeRequest,
  protectedResourceMetadata,
  registerClient,
  safeNext,
  sha256,
  verifyAccess,
  wwwAuthenticate,
  type AuthorizeRequest,
} from "./mcp-oauth";

const NOW = new Date("2026-12-17T21:00:00Z");
const ALLOW = "edo@example.com, dafna@example.com";
const CALLBACK = REDIRECT_URIS[0];
const ORIGIN = "https://home.example";
const VERIFIER = "a".repeat(50);
const CHALLENGE = sha256(VERIFIER);

let db: Db;
beforeEach(() => {
  db = createMemoryDb();
});

async function client(uris: string[] = [CALLBACK]): Promise<string> {
  const r = await registerClient(db, { redirect_uris: uris, client_name: "Claude" }, NOW);
  if (!r.ok) throw new Error(r.description);
  return String(r.client.client_id);
}

async function authorized(email = "edo@example.com"): Promise<{ code: string; request: AuthorizeRequest }> {
  const clientId = await client();
  const parsed = await parseAuthorizeRequest(db, {
    client_id: clientId,
    redirect_uri: CALLBACK,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "xyz",
  });
  if (!parsed.ok) throw new Error(parsed.error);
  const url = await approve(db, parsed.request, email, ALLOW, NOW);
  return { code: new URL(url!).searchParams.get("code")!, request: parsed.request };
}

async function tokens(email?: string) {
  const { code, request } = await authorized(email);
  const r = await exchangeToken(db, { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: request.clientId, code_verifier: VERIFIER }, ALLOW, NOW);
  if (!r.ok) throw new Error(r.description);
  return { ...r.body, clientId: request.clientId };
}

describe("helpers", () => {
  it("hashes to base64url and makes distinct secrets", () => {
    expect(sha256("abc")).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");
    expect(newSecret()).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newSecret()).not.toBe(newSecret());
  });

  it("builds the discovery documents", () => {
    expect(protectedResourceMetadata(ORIGIN)).toMatchObject({ resource: `${ORIGIN}/api/mcp`, authorization_servers: [ORIGIN] });
    expect(authServerMetadata(ORIGIN)).toMatchObject({
      issuer: ORIGIN,
      authorization_endpoint: `${ORIGIN}/mcp/authorize`,
      token_endpoint: `${ORIGIN}/api/mcp/oauth/token`,
      registration_endpoint: `${ORIGIN}/api/mcp/oauth/register`,
      code_challenge_methods_supported: ["S256"],
    });
    expect(wwwAuthenticate(ORIGIN)).toBe(`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource"`);
  });

  it.each([
    ["/mcp/authorize?client_id=x", "/mcp/authorize?client_id=x"],
    ["/", "/"],
    [["/inventory", "/x"], "/inventory"],
    [undefined, "/"],
    ["", "/"],
    ["https://evil.example", "/"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
  ])("safeNext(%j) is %s", (next, want) => {
    expect(safeNext(next as string | string[] | undefined)).toBe(want);
  });

  it("reads form and JSON bodies", () => {
    expect(formFields("application/x-www-form-urlencoded", "a=1&b=two")).toEqual({ a: "1", b: "two" });
    expect(formFields(null, "a=1")).toEqual({ a: "1" });
    expect(formFields("application/json", '{"a":"1"}')).toEqual({ a: "1" });
    expect(formFields("application/json; charset=utf-8", "[1]")).toEqual({});
    expect(formFields("application/json", "{oops")).toEqual({});
  });
});

describe("registerClient", () => {
  it("registers a public client for Claude's callback, the same id each time", async () => {
    const a = await registerClient(db, { redirect_uris: [REDIRECT_URIS[1], REDIRECT_URIS[0]], client_name: "  Claude  ", token_endpoint_auth_method: "none" }, NOW);
    const b = await registerClient(db, { redirect_uris: [...REDIRECT_URIS] }, NOW);
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;
    expect(a.client).toMatchObject({ client_name: "Claude", token_endpoint_auth_method: "none", redirect_uris: [...REDIRECT_URIS].sort(), client_id_issued_at: NOW.getTime() / 1000 });
    expect(b.client.client_id).toBe(a.client.client_id);
    expect(b.client.client_name).toBe("Claude");
    expect(await db.repo("mcpClients").list()).toHaveLength(1);
  });

  it.each([
    ["not an object", "x", "invalid_client_metadata"],
    ["an array", [], "invalid_client_metadata"],
    ["no redirect", {}, "invalid_redirect_uri"],
    ["empty redirect list", { redirect_uris: [] }, "invalid_redirect_uri"],
    ["non-string redirect", { redirect_uris: [1] }, "invalid_redirect_uri"],
    ["other site", { redirect_uris: ["https://evil.example/cb"] }, "invalid_redirect_uri"],
    ["one bad among good", { redirect_uris: [CALLBACK, "http://localhost/cb"] }, "invalid_redirect_uri"],
    ["confidential client", { redirect_uris: [CALLBACK], token_endpoint_auth_method: "client_secret_post" }, "invalid_client_metadata"],
  ])("refuses %s", async (_, body, error) => {
    const r = await registerClient(db, body);
    expect(r).toMatchObject({ ok: false, status: 400, error });
  });
});

describe("parseAuthorizeRequest", () => {
  const good = (clientId: string) => ({
    client_id: clientId,
    redirect_uri: CALLBACK,
    response_type: "code",
    code_challenge: CHALLENGE,
    code_challenge_method: "S256",
    state: "s1",
  });

  it("accepts a full request", async () => {
    const id = await client();
    expect(await parseAuthorizeRequest(db, good(id))).toEqual({ ok: true, request: { clientId: id, redirectUri: CALLBACK, state: "s1", challenge: CHALLENGE } });
  });

  it("uses the only redirect when none is sent, and takes the first of repeated params", async () => {
    const id = await client();
    const r = await parseAuthorizeRequest(db, { ...good(id), redirect_uri: undefined, state: ["a", "b"] });
    expect(r).toMatchObject({ ok: true, request: { redirectUri: CALLBACK, state: "a" } });
  });

  it("needs the redirect when the client has two", async () => {
    const id = await client([...REDIRECT_URIS]);
    expect(await parseAuthorizeRequest(db, { ...good(id), redirect_uri: undefined })).toEqual({ ok: false, error: AUTHORIZE_ERRORS.client });
  });

  it("refuses unknown clients and other redirects", async () => {
    const id = await client();
    expect(await parseAuthorizeRequest(db, { ...good(id), client_id: undefined })).toEqual({ ok: false, error: AUTHORIZE_ERRORS.client });
    expect(await parseAuthorizeRequest(db, { ...good(id), client_id: "nope" })).toEqual({ ok: false, error: AUTHORIZE_ERRORS.client });
    expect(await parseAuthorizeRequest(db, { ...good(id), redirect_uri: REDIRECT_URIS[1] })).toEqual({ ok: false, error: AUTHORIZE_ERRORS.client });
  });

  it.each([
    ["response_type", "token"],
    ["code_challenge_method", "plain"],
    ["code_challenge", "short"],
    ["code_challenge", undefined],
  ])("refuses %s=%s", async (key, value) => {
    const id = await client();
    expect(await parseAuthorizeRequest(db, { ...good(id), [key]: value })).toEqual({ ok: false, error: AUTHORIZE_ERRORS.request });
  });
});

describe("approve and deny", () => {
  it("sends a code and the state back to Claude", async () => {
    const { request } = await authorized();
    const url = new URL((await approve(db, request, "Edo@Example.com", ALLOW, NOW))!);
    expect(`${url.origin}${url.pathname}`).toBe(CALLBACK);
    expect(url.searchParams.get("state")).toBe("xyz");
    expect(url.searchParams.get("code")).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it("leaves out an empty state", async () => {
    const { request } = await authorized();
    const url = new URL((await approve(db, { ...request, state: "" }, "edo@example.com", ALLOW, NOW))!);
    expect(url.searchParams.has("state")).toBe(false);
    expect(new URL(denyUrl({ ...request, state: "" })).search).toBe("?error=access_denied");
  });

  it("gives nothing to someone off the allowlist", async () => {
    const { request } = await authorized();
    expect(await approve(db, request, "stranger@example.com", ALLOW, NOW)).toBeUndefined();
  });

  it("deny sends access_denied with the state", async () => {
    const { request } = await authorized();
    const url = new URL(denyUrl(request));
    expect(url.searchParams.get("error")).toBe("access_denied");
    expect(url.searchParams.get("state")).toBe("xyz");
  });
});

describe("exchangeToken", () => {
  it("trades a code for tokens once", async () => {
    const { code, request } = await authorized();
    const form = { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: request.clientId, code_verifier: VERIFIER };
    const r = await exchangeToken(db, form, ALLOW, NOW);
    expect(r).toMatchObject({ ok: true, body: { token_type: "Bearer", expires_in: ACCESS_TTL_S, scope: "home" } });
    expect(await exchangeToken(db, form, ALLOW, NOW)).toMatchObject({ ok: false, error: "invalid_grant" });
  });

  it("works without client_id", async () => {
    const { code } = await authorized();
    const r = await exchangeToken(db, { grant_type: "authorization_code", code, redirect_uri: CALLBACK, code_verifier: VERIFIER }, ALLOW, NOW);
    expect(r.ok).toBe(true);
  });

  it.each([
    ["wrong verifier", { code_verifier: "b".repeat(50) }, NOW],
    ["no verifier", { code_verifier: undefined }, NOW],
    ["wrong redirect", { redirect_uri: REDIRECT_URIS[1] }, NOW],
    ["wrong client", { client_id: "other" }, NOW],
    ["expired code", {}, new Date(NOW.getTime() + CODE_TTL_MS)],
  ])("refuses a code with %s, and burns it", async (_, change, when) => {
    const { code, request } = await authorized();
    const form = { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: request.clientId, code_verifier: VERIFIER };
    expect(await exchangeToken(db, { ...form, ...change }, ALLOW, when)).toMatchObject({ ok: false, error: "invalid_grant" });
    expect(await exchangeToken(db, form, ALLOW, NOW)).toMatchObject({ ok: false, error: "invalid_grant" });
  });

  it("refuses a code when the email left the allowlist", async () => {
    const { code, request } = await authorized();
    const form = { grant_type: "authorization_code", code, redirect_uri: CALLBACK, client_id: request.clientId, code_verifier: VERIFIER };
    expect(await exchangeToken(db, form, "dafna@example.com", NOW)).toMatchObject({ ok: false, error: "invalid_grant" });
  });

  it("refuses unknown codes and grants", async () => {
    expect(await exchangeToken(db, { grant_type: "authorization_code" }, ALLOW, NOW)).toMatchObject({ ok: false, error: "invalid_grant" });
    expect(await exchangeToken(db, { grant_type: "password" }, ALLOW, NOW)).toMatchObject({ ok: false, error: "unsupported_grant_type" });
    expect(await exchangeToken(db, {}, ALLOW, NOW)).toMatchObject({ ok: false, error: "unsupported_grant_type" });
  });

  it("rotates refresh tokens", async () => {
    const t = await tokens();
    const later = new Date(NOW.getTime() + 2 * 60 * 60_000);
    const r = await exchangeToken(db, { grant_type: "refresh_token", refresh_token: t.refresh_token, client_id: t.clientId }, ALLOW, later);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.body.refresh_token).not.toBe(t.refresh_token);
    expect(await verifyAccess(db, `Bearer ${r.body.access_token}`, ALLOW, later)).toBe("edo@example.com");
    // The old one is gone.
    expect(await exchangeToken(db, { grant_type: "refresh_token", refresh_token: t.refresh_token }, ALLOW, later)).toMatchObject({ ok: false, error: "invalid_grant" });
  });

  it.each([
    ["an access token", (t: { access_token: string }) => ({ refresh_token: t.access_token }), NOW, ALLOW],
    ["no token", () => ({}), NOW, ALLOW],
    ["another client", (t: { refresh_token: string }) => ({ refresh_token: t.refresh_token, client_id: "other" }), NOW, ALLOW],
    ["an expired token", (t: { refresh_token: string }) => ({ refresh_token: t.refresh_token }), new Date(NOW.getTime() + REFRESH_TTL_MS), ALLOW],
    ["an email off the allowlist", (t: { refresh_token: string }) => ({ refresh_token: t.refresh_token }), NOW, "dafna@example.com"],
  ])("refuses refresh with %s", async (_, form, when, allow) => {
    const t = await tokens();
    expect(await exchangeToken(db, { grant_type: "refresh_token", ...form(t) }, allow, when)).toMatchObject({ ok: false, error: "invalid_grant" });
  });
});

describe("verifyAccess", () => {
  it("returns the email for a live access token", async () => {
    const t = await tokens("dafna@example.com");
    expect(await verifyAccess(db, `Bearer ${t.access_token}`, ALLOW, NOW)).toBe("dafna@example.com");
    expect(await verifyAccess(db, `bearer ${t.access_token}`, ALLOW, NOW)).toBe("dafna@example.com");
  });

  it("refuses everything else", async () => {
    const t = await tokens();
    expect(await verifyAccess(db, null, ALLOW, NOW)).toBeUndefined();
    expect(await verifyAccess(db, t.access_token, ALLOW, NOW)).toBeUndefined();
    expect(await verifyAccess(db, "Bearer nope", ALLOW, NOW)).toBeUndefined();
    expect(await verifyAccess(db, `Bearer ${t.refresh_token}`, ALLOW, NOW)).toBeUndefined();
    expect(await verifyAccess(db, `Bearer ${t.access_token}`, ALLOW, new Date(NOW.getTime() + ACCESS_TTL_S * 1000))).toBeUndefined();
    expect(await verifyAccess(db, `Bearer ${t.access_token}`, "dafna@example.com", NOW)).toBeUndefined();
  });
});
