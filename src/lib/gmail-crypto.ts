import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes, timingSafeEqual } from "node:crypto";
import { safeFrom } from "@/lib/nav";

type Env = Record<string, string | undefined>;

export const TOKEN_INFO = "gmail-refresh-token";
export const STATE_INFO = "gmail-oauth-state";
const VERSION = "v1";

function keyFor(info: string, env: Env): Buffer {
  const secret = env.AUTH_SECRET;
  if (!secret) throw new Error("AUTH_SECRET is not set");
  return Buffer.from(hkdfSync("sha256", secret, Buffer.alloc(0), info, 32));
}

/** AES-256-GCM with a key derived from AUTH_SECRET (HKDF). Output: "v1.iv.tag.data" in base64url. */
export function encryptToken(plain: string, env: Env = process.env): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(TOKEN_INFO, env), iv);
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return [VERSION, iv, cipher.getAuthTag(), data].map((p) => (typeof p === "string" ? p : p.toString("base64url"))).join(".");
}

/** undefined when the text is not ours, was changed, or AUTH_SECRET changed. */
export function decryptToken(encrypted: string, env: Env = process.env): string | undefined {
  const [version, iv, tag, data, ...rest] = encrypted.split(".");
  if (version !== VERSION || !iv || !tag || data === undefined || rest.length > 0) return undefined;
  try {
    const decipher = createDecipheriv("aes-256-gcm", keyFor(TOKEN_INFO, env), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
  } catch {
    return undefined;
  }
}

const sign = (payload: string, env: Env) => createHmac("sha256", keyFor(STATE_INFO, env)).update(payload).digest("base64url");

/** `from`: a safe same-origin path to return to after Google. */
export type OAuthState = { email: string; nonce: string; expires: number; from?: string };

/** A signed value the browser carries to Google and back. */
export function makeState(state: OAuthState, env: Env = process.env): string {
  const payload = Buffer.from(JSON.stringify(state)).toString("base64url");
  return `${payload}.${sign(payload, env)}`;
}

/** The state when the signature is ours and it has not expired. Otherwise undefined. */
export function readState(raw: string | null | undefined, now: Date, env: Env = process.env): OAuthState | undefined {
  const [payload, mac, ...rest] = (raw ?? "").split(".");
  if (!payload || !mac || rest.length > 0) return undefined;
  const expected = Buffer.from(sign(payload, env));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return undefined;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<OAuthState>;
    if (typeof s.email !== "string" || typeof s.nonce !== "string" || typeof s.expires !== "number") return undefined;
    if (s.expires <= now.getTime()) return undefined;
    const from = safeFrom(s.from);
    return { email: s.email, nonce: s.nonce, expires: s.expires, ...(from ? { from } : {}) };
  } catch {
    return undefined;
  }
}

export const newNonce = () => randomBytes(16).toString("base64url");
