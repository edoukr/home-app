import { describe, expect, it, vi } from "vitest";
import { canSync, DEFAULT_SYNC_ACCOUNT, isSchedulerToken } from "./riseup-auth";

const NOW = new Date("2026-12-04T10:00:00Z");
const env = { AUTH_URL: "https://app.example.run.app", ALLOWED_EMAILS: "me@x.com" };
const good = { aud: "https://app.example.run.app", email: DEFAULT_SYNC_ACCOUNT, email_verified: "true", exp: String(NOW.getTime() / 1000 + 600) };
const info = (over: Record<string, unknown> = {}, status = 200) => vi.fn(async () => new Response(JSON.stringify({ ...good, ...over }), { status }));

describe("isSchedulerToken", () => {
  it("accepts the right audience and service account", async () => {
    const fetchFn = info();
    expect(await isSchedulerToken("Bearer tok/en", env, fetchFn, NOW)).toBe(true);
    expect(fetchFn).toHaveBeenCalledWith("https://oauth2.googleapis.com/tokeninfo?id_token=tok%2Fen");
  });
  it("uses the env overrides", async () => {
    const e = { RISEUP_SYNC_AUDIENCE: "https://other", RISEUP_SYNC_ACCOUNT: "s@p.iam.gserviceaccount.com" };
    expect(await isSchedulerToken("Bearer t", e, info({ aud: "https://other", email: "s@p.iam.gserviceaccount.com" }), NOW)).toBe(true);
  });
  it.each([
    ["wrong audience", { aud: "https://evil" }],
    ["wrong account", { email: "riseup-sync@other.iam.gserviceaccount.com" }],
    ["unverified email", { email_verified: "false" }],
    ["expired", { exp: String(NOW.getTime() / 1000 - 1) }],
    ["no exp", { exp: undefined }],
  ])("rejects %s", async (_n, over) => {
    expect(await isSchedulerToken("Bearer t", env, info(over), NOW)).toBe(false);
  });
  it("rejects when Google says no, or the call fails", async () => {
    expect(await isSchedulerToken("Bearer t", env, info({}, 400), NOW)).toBe(false);
    expect(await isSchedulerToken("Bearer t", env, vi.fn(async () => { throw new Error("x"); }), NOW)).toBe(false);
  });
  it("rejects a missing header, a wrong scheme, or no audience configured", async () => {
    const fetchFn = info();
    expect(await isSchedulerToken(null, env, fetchFn, NOW)).toBe(false);
    expect(await isSchedulerToken("Basic abc", env, fetchFn, NOW)).toBe(false);
    expect(await isSchedulerToken("Bearer t", {}, fetchFn, NOW)).toBe(false);
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("uses process.env and global fetch by default", async () => {
    expect(await isSchedulerToken(undefined)).toBe(false);
  });
});

describe("canSync", () => {
  it("lets an allowlisted user in without asking Google", async () => {
    const fetchFn = info();
    expect(await canSync({ session: "me@x.com" }, env, fetchFn, NOW)).toBe(true);
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it("lets the scheduler in, and nobody else", async () => {
    expect(await canSync({ authorization: "Bearer t" }, env, info(), NOW)).toBe(true);
    expect(await canSync({ session: "stranger@x.com", authorization: "Bearer t" }, env, info({ aud: "x" }), NOW)).toBe(false);
    expect(await canSync({}, env, info(), NOW)).toBe(false);
  });
  it("defaults to process.env", async () => {
    expect(await canSync({})).toBe(false);
  });
});
