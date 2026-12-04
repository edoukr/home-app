import { describe, expect, it } from "vitest";
import { createHmac, hkdfSync } from "node:crypto";
import { decryptToken, encryptToken, makeState, newNonce, readState, STATE_INFO } from "./gmail-crypto";

const env = { AUTH_SECRET: "secret-one" };
const now = new Date("2026-12-04T10:00:00Z");

describe("token encryption", () => {
  it("round-trips and does not show the token", () => {
    const enc = encryptToken("1//refresh-token", env);
    expect(enc).not.toContain("refresh");
    expect(decryptToken(enc, env)).toBe("1//refresh-token");
  });
  it("uses a new iv each time", () => {
    expect(encryptToken("x", env)).not.toBe(encryptToken("x", env));
  });
  it("reads AUTH_SECRET from process.env by default", () => {
    process.env.AUTH_SECRET = "from-process";
    const enc = encryptToken("t");
    const back = decryptToken(enc);
    delete process.env.AUTH_SECRET;
    expect(back).toBe("t");
  });
  it("fails closed with another secret, a changed value or junk", () => {
    const enc = encryptToken("x", env);
    expect(decryptToken(enc, { AUTH_SECRET: "other" })).toBeUndefined();
    const parts = enc.split(".");
    parts[3] = Buffer.from("changed").toString("base64url");
    expect(decryptToken(parts.join("."), env)).toBeUndefined();
    expect(decryptToken("junk", env)).toBeUndefined();
    expect(decryptToken("v2.a.b.c", env)).toBeUndefined();
    expect(decryptToken(`${enc}.extra`, env)).toBeUndefined();
    expect(decryptToken("v1.a.b", env)).toBeUndefined();
  });
  it("needs AUTH_SECRET", () => {
    expect(() => encryptToken("x", {})).toThrow("AUTH_SECRET");
  });
});

describe("state", () => {
  const state = { email: "a@b.c", nonce: "n", expires: now.getTime() + 1000 };
  it("round-trips", () => {
    expect(readState(makeState(state, env), now, env)).toEqual(state);
  });
  it("reads process.env by default", () => {
    process.env.AUTH_SECRET = "p";
    const ok = readState(makeState(state), now);
    delete process.env.AUTH_SECRET;
    expect(ok).toEqual(state);
  });
  it("rejects expired, forged, other-secret and junk", () => {
    expect(readState(makeState({ ...state, expires: now.getTime() }, env), now, env)).toBeUndefined();
    const [payload, mac] = makeState(state, env).split(".");
    const forged = Buffer.from(JSON.stringify({ ...state, email: "x@y.z" })).toString("base64url");
    expect(readState(`${forged}.${mac}`, now, env)).toBeUndefined();
    expect(readState(`${payload}.short`, now, env)).toBeUndefined();
    expect(readState(makeState(state, env), now, { AUTH_SECRET: "other" })).toBeUndefined();
    for (const raw of [null, undefined, "", "a", "a.b.c"]) expect(readState(raw, now, env)).toBeUndefined();
  });
  it("rejects a signed payload that is not a state", () => {
    const signed = (text: string) => {
      const payload = Buffer.from(text).toString("base64url");
      const key = Buffer.from(hkdfSync("sha256", env.AUTH_SECRET, Buffer.alloc(0), STATE_INFO, 32));
      return `${payload}.${createHmac("sha256", key).update(payload).digest("base64url")}`;
    };
    expect(readState(signed(JSON.stringify({ email: 1 })), now, env)).toBeUndefined();
    expect(readState(signed("not json"), now, env)).toBeUndefined();
  });
  it("makes different nonces", () => {
    expect(newNonce()).not.toBe(newNonce());
  });
});

describe("state from", () => {
  const base = { email: "me@x.com", nonce: "n", expires: Date.now() + 60_000 };
  it("keeps a safe from and drops an unsafe one", () => {
    const at = new Date();
    expect(readState(makeState({ ...base, from: "/" }, env), at, env)?.from).toBe("/");
    expect(readState(makeState({ ...base, from: "//evil.com" }, env), at, env)).not.toHaveProperty("from");
  });
});
