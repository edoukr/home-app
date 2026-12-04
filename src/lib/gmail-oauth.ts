import { isAllowedEmail } from "@/lib/allowlist";
import { appOrigin } from "@/lib/app-origin";
import { makeState, newNonce, readState } from "@/lib/gmail-crypto";
import { safeFrom } from "@/lib/nav";

type Env = Record<string, string | undefined>;
export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const STATE_MINUTES = 10;
export const COOKIE = "gmail_oauth";
export const CALLBACK_PATH = "/api/gmail/callback";

/** Bases are overridable so Playwright can use a fake Google. */
export const authBase = (env: Env) => env.GOOGLE_AUTH_BASE?.trim() || "https://accounts.google.com";
export const tokenBase = (env: Env) => env.GOOGLE_TOKEN_BASE?.trim() || "https://oauth2.googleapis.com";
export const gmailBase = (env: Env) => env.GMAIL_API_BASE?.trim() || "https://gmail.googleapis.com";

export function oauthConfigured(env: Env = process.env): boolean {
  return !!(env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET && env.AUTH_SECRET);
}

export const redirectUri = (origin: string, env: Env = process.env) => `${appOrigin(origin, env)}${CALLBACK_PATH}`;

/** The Google URL to send the user to, and the nonce for the cookie. undefined when the user may not connect. */
export function startConnect(
  email: string | null | undefined,
  origin: string,
  env: Env = process.env,
  now: Date = new Date(),
  from?: unknown,
): { url: string; nonce: string } | undefined {
  if (!email || !isAllowedEmail(email, env.ALLOWED_EMAILS) || !oauthConfigured(env)) return undefined;
  const nonce = newNonce();
  const back = safeFrom(from);
  const state = makeState({ email: email.toLowerCase(), nonce, expires: now.getTime() + STATE_MINUTES * 60_000, ...(back ? { from: back } : {}) }, env);
  const params = new URLSearchParams({
    client_id: env.AUTH_GOOGLE_ID!,
    redirect_uri: redirectUri(origin, env),
    response_type: "code",
    scope: SCOPE,
    access_type: "offline",
    prompt: "consent",
    login_hint: email,
    state,
  });
  return { url: `${authBase(env)}/o/oauth2/v2/auth?${params}`, nonce };
}

/** The callback is ours only when the session user, the signed state and the cookie all agree. */
export function checkCallback(
  input: { email: string | null | undefined; state: string | null; cookieNonce: string | undefined },
  env: Env = process.env,
  now: Date = new Date(),
): { email: string; from: string | null } | undefined {
  const state = readState(input.state, now, env);
  if (!state || !input.email || !input.cookieNonce) return undefined;
  if (state.nonce !== input.cookieNonce || state.email !== input.email.toLowerCase()) return undefined;
  return isAllowedEmail(state.email, env.ALLOWED_EMAILS) ? { email: state.email, from: state.from ?? null } : undefined;
}

/** Where the callback sends the person: back to where they started (with the result), or the Gmail page. */
export function returnUrl(from: string | null | undefined, msg: string): string {
  const safe = safeFrom(from);
  if (!safe) return `/settings/gmail?msg=${msg}`;
  const [path, hash] = safe.split("#");
  return `${path}${path.includes("?") ? "&" : "?"}gmail=${msg}${hash ? `#${hash}` : ""}`;
}

export type Tokens = { accessToken: string; refreshToken: string };

/** Exchange the code. Never logs tokens. undefined on any failure or when Google sent no refresh token. */
export async function exchangeCode(
  code: string,
  origin: string,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
): Promise<Tokens | undefined> {
  try {
    const res = await fetchFn(`${tokenBase(env)}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: env.AUTH_GOOGLE_ID ?? "",
        client_secret: env.AUTH_GOOGLE_SECRET ?? "",
        redirect_uri: redirectUri(origin, env),
        grant_type: "authorization_code",
      }),
    });
    if (!res.ok) return undefined;
    const body = (await res.json()) as Record<string, unknown>;
    if (typeof body.access_token !== "string" || typeof body.refresh_token !== "string" || !body.refresh_token) return undefined;
    return { accessToken: body.access_token, refreshToken: body.refresh_token };
  } catch {
    return undefined;
  }
}

export type AccessResult = { ok: true; accessToken: string } | { ok: false; reason: "invalid_grant" | "error" };

export async function refreshAccess(refreshToken: string, env: Env = process.env, fetchFn: FetchFn = fetch): Promise<AccessResult> {
  try {
    const res = await fetchFn(`${tokenBase(env)}/token`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        refresh_token: refreshToken,
        client_id: env.AUTH_GOOGLE_ID ?? "",
        client_secret: env.AUTH_GOOGLE_SECRET ?? "",
        grant_type: "refresh_token",
      }),
    });
    const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok && typeof body.access_token === "string") return { ok: true, accessToken: body.access_token };
    return { ok: false, reason: body.error === "invalid_grant" ? "invalid_grant" : "error" };
  } catch {
    return { ok: false, reason: "error" };
  }
}

/** Best effort: the token may already be dead. */
export async function revokeToken(refreshToken: string, env: Env = process.env, fetchFn: FetchFn = fetch): Promise<boolean> {
  try {
    const res = await fetchFn(`${tokenBase(env)}/revoke`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ token: refreshToken }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** The Gmail address behind the token. */
export async function gmailAddress(accessToken: string, env: Env = process.env, fetchFn: FetchFn = fetch): Promise<string | undefined> {
  try {
    const res = await fetchFn(`${gmailBase(env)}/gmail/v1/users/me/profile`, { headers: { authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return undefined;
    const body = (await res.json()) as Record<string, unknown>;
    return typeof body.emailAddress === "string" && body.emailAddress ? body.emailAddress.toLowerCase() : undefined;
  } catch {
    return undefined;
  }
}
