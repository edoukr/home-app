import { createHash, randomBytes } from "node:crypto";
import { isAllowedEmail } from "@/lib/allowlist";
import type { Db } from "@/lib/db";

/*
 * OAuth 2.1 for the MCP endpoint. A Claude custom connector needs OAuth with dynamic client
 * registration, and Google has none, so the app is its own authorization server. A person signs
 * in with the normal Google login (same allowlist), approves on /mcp/authorize, and Claude gets a
 * one-time code (PKCE S256) that it trades for tokens. Only hashes of codes and tokens are stored.
 */

export const CLIENTS = "mcpClients";
export const CODES = "mcpCodes";
export const TOKENS = "mcpTokens";

/** Claude's OAuth callbacks. No other redirect is ever accepted. */
export const REDIRECT_URIS: readonly string[] = ["https://claude.ai/api/mcp/auth_callback", "https://claude.com/api/mcp/auth_callback"];

export const CODE_TTL_MS = 5 * 60_000;
export const ACCESS_TTL_S = 60 * 60;
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60_000;
export const SCOPE = "home";
export const MCP_PATH = "/api/mcp";
export const AUTHORIZE_PATH = "/mcp/authorize";

export type McpClient = { id: string; name: string; redirectUris: string[]; createdAt: string };
type Code = { id: string; clientId: string; redirectUri: string; challenge: string; email: string; expiresAt: string };
type Token = { id: string; kind: "access" | "refresh"; clientId: string; email: string; expiresAt: string; createdAt: string };

/** SHA-256 of a string, base64url. */
export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("base64url");
}

/** A random secret for a code or a token. */
export function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : "");

// ---------- Metadata ----------

export function protectedResourceMetadata(origin: string) {
  return {
    resource: `${origin}${MCP_PATH}`,
    authorization_servers: [origin],
    bearer_methods_supported: ["header"],
    scopes_supported: [SCOPE],
    resource_name: "בית",
  };
}

export function authServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}${AUTHORIZE_PATH}`,
    token_endpoint: `${origin}${MCP_PATH}/oauth/token`,
    registration_endpoint: `${origin}${MCP_PATH}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    scopes_supported: [SCOPE],
  };
}

/** The header on a 401 from the MCP endpoint: it tells Claude where to start sign-in. */
export function wwwAuthenticate(origin: string): string {
  return `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource"`;
}

// ---------- Client registration ----------

export type OAuthError = { ok: false; status: number; error: string; description: string };
const fail = (error: string, description: string, status = 400): OAuthError => ({ ok: false, status, error, description });

const MAX_NAME = 100;

/**
 * Dynamic client registration. Public clients only, and only Claude's callbacks. The client id
 * comes from the redirect URIs, so registering again returns the same client and nothing grows.
 */
export async function registerClient(db: Db, body: unknown, now: Date = new Date()): Promise<{ ok: true; client: Record<string, unknown> } | OAuthError> {
  if (!isObject(body)) return fail("invalid_client_metadata", "body must be a JSON object");
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length === 0 || !uris.every((u) => typeof u === "string")) {
    return fail("invalid_redirect_uri", "redirect_uris must be a non-empty list");
  }
  if (!uris.every((u) => REDIRECT_URIS.includes(u))) return fail("invalid_redirect_uri", "only Claude's callback is allowed");
  const method = body.token_endpoint_auth_method;
  if (method !== undefined && method !== "none") return fail("invalid_client_metadata", "only public clients (token_endpoint_auth_method none)");
  const redirectUris = [...new Set(uris as string[])].sort();
  const id = `claude-${sha256(redirectUris.join(" ")).slice(0, 16)}`;
  const name = str(body.client_name).trim().slice(0, MAX_NAME) || "Claude";
  const createdAt = now.toISOString();
  await db.repo<McpClient>(CLIENTS).set(id, { name, redirectUris, createdAt });
  return {
    ok: true,
    client: {
      client_id: id,
      client_id_issued_at: Math.floor(now.getTime() / 1000),
      client_name: name,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
    },
  };
}

// ---------- Authorization ----------

export type AuthorizeRequest = { clientId: string; redirectUri: string; state: string; challenge: string };
type Params = Record<string, string | string[] | undefined>;

const one = (v: string | string[] | undefined): string => (Array.isArray(v) ? str(v[0]) : str(v));
const CHALLENGE = /^[A-Za-z0-9_-]{43,128}$/;

/** Hebrew errors for the consent page. A bad request never redirects anywhere. */
export const AUTHORIZE_ERRORS = {
  client: "הבקשה לא הגיעה מ-Claude, או שהחיבור ישן. צריך להתחיל את החיבור מחדש ב-Claude.",
  request: "הבקשה לא שלמה. צריך להתחיל את החיבור מחדש ב-Claude.",
} as const;

/** Check an authorization request against the registered client. */
export async function parseAuthorizeRequest(db: Db, params: Params): Promise<{ ok: true; request: AuthorizeRequest } | { ok: false; error: string }> {
  const client = await db.repo<McpClient>(CLIENTS).get(one(params.client_id) || "-");
  if (!client) return { ok: false, error: AUTHORIZE_ERRORS.client };
  const asked = one(params.redirect_uri);
  const redirectUri = asked || (client.redirectUris.length === 1 ? client.redirectUris[0] : "");
  if (!client.redirectUris.includes(redirectUri)) return { ok: false, error: AUTHORIZE_ERRORS.client };
  const challenge = one(params.code_challenge);
  if (one(params.response_type) !== "code" || one(params.code_challenge_method) !== "S256" || !CHALLENGE.test(challenge)) {
    return { ok: false, error: AUTHORIZE_ERRORS.request };
  }
  return { ok: true, request: { clientId: client.id, redirectUri, state: one(params.state), challenge } };
}

const withParams = (base: string, params: Record<string, string>): string => {
  const url = new URL(base);
  for (const [k, v] of Object.entries(params)) if (v) url.searchParams.set(k, v);
  return url.toString();
};

/** "לאשר": a one-time code for this person. Returns where to send the browser. */
export async function approve(db: Db, request: AuthorizeRequest, email: string, allowlist: string | undefined, now: Date = new Date()): Promise<string | undefined> {
  if (!isAllowedEmail(email, allowlist)) return undefined;
  const code = newSecret();
  await db.repo<Code>(CODES).set(sha256(code), {
    clientId: request.clientId,
    redirectUri: request.redirectUri,
    challenge: request.challenge,
    email: email.trim().toLowerCase(),
    expiresAt: new Date(now.getTime() + CODE_TTL_MS).toISOString(),
  });
  return withParams(request.redirectUri, { code, state: request.state });
}

/** "לא עכשיו". */
export function denyUrl(request: AuthorizeRequest): string {
  return withParams(request.redirectUri, { error: "access_denied", state: request.state });
}

// ---------- Tokens ----------

export type TokenResponse = { access_token: string; token_type: "Bearer"; expires_in: number; refresh_token: string; scope: string };

async function issueTokens(db: Db, clientId: string, email: string, now: Date): Promise<TokenResponse> {
  const access = newSecret();
  const refresh = newSecret();
  const tokens = db.repo<Token>(TOKENS);
  const createdAt = now.toISOString();
  await tokens.set(sha256(access), { kind: "access", clientId, email, createdAt, expiresAt: new Date(now.getTime() + ACCESS_TTL_S * 1000).toISOString() });
  await tokens.set(sha256(refresh), { kind: "refresh", clientId, email, createdAt, expiresAt: new Date(now.getTime() + REFRESH_TTL_MS).toISOString() });
  return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL_S, refresh_token: refresh, scope: SCOPE };
}

const expired = (expiresAt: string, now: Date) => Date.parse(expiresAt) <= now.getTime();

/** The token endpoint. `form` is the posted form (or JSON) as plain strings. */
export async function exchangeToken(db: Db, form: Record<string, unknown>, allowlist: string | undefined, now: Date = new Date()): Promise<{ ok: true; body: TokenResponse } | OAuthError> {
  const grant = str(form.grant_type);
  const clientId = str(form.client_id);
  if (grant === "authorization_code") {
    const codes = db.repo<Code>(CODES);
    const key = sha256(str(form.code));
    const code = await codes.get(key);
    if (!code) return fail("invalid_grant", "unknown or used code");
    // One use only, whatever happens next.
    await codes.delete(key);
    if (expired(code.expiresAt, now)) return fail("invalid_grant", "code expired");
    if ((clientId && clientId !== code.clientId) || str(form.redirect_uri) !== code.redirectUri) return fail("invalid_grant", "client or redirect_uri does not match");
    if (sha256(str(form.code_verifier)) !== code.challenge) return fail("invalid_grant", "PKCE check failed");
    if (!isAllowedEmail(code.email, allowlist)) return fail("invalid_grant", "not allowed");
    return { ok: true, body: await issueTokens(db, code.clientId, code.email, now) };
  }
  if (grant === "refresh_token") {
    const tokens = db.repo<Token>(TOKENS);
    const key = sha256(str(form.refresh_token));
    const token = await tokens.get(key);
    if (!token || token.kind !== "refresh") return fail("invalid_grant", "unknown refresh token");
    // Rotation: the old refresh token is gone once used.
    await tokens.delete(key);
    if (expired(token.expiresAt, now)) return fail("invalid_grant", "refresh token expired");
    if (clientId && clientId !== token.clientId) return fail("invalid_grant", "client does not match");
    if (!isAllowedEmail(token.email, allowlist)) return fail("invalid_grant", "not allowed");
    return { ok: true, body: await issueTokens(db, token.clientId, token.email, now) };
  }
  return fail("unsupported_grant_type", "use authorization_code or refresh_token");
}

/** The email behind a bearer header, or undefined. The allowlist is checked on every call. */
export async function verifyAccess(db: Db, header: string | null, allowlist: string | undefined, now: Date = new Date()): Promise<string | undefined> {
  const match = /^Bearer\s+(\S+)$/i.exec(header ?? "");
  if (!match) return undefined;
  const token = await db.repo<Token>(TOKENS).get(sha256(match[1]));
  if (!token || token.kind !== "access" || expired(token.expiresAt, now)) return undefined;
  return isAllowedEmail(token.email, allowlist) ? token.email : undefined;
}

/** The posted body of the token endpoint, form or JSON, as a plain object. */
export function formFields(contentType: string | null, raw: string): Record<string, unknown> {
  if ((contentType ?? "").includes("application/json")) {
    try {
      const parsed: unknown = JSON.parse(raw);
      return isObject(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return Object.fromEntries(new URLSearchParams(raw));
}

/** A path the login may send the browser back to: same origin only. */
export function safeNext(next: string | string[] | undefined): string {
  const path = one(next);
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "/";
  return path;
}
