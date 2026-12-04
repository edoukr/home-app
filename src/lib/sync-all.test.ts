import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "./db/memory";
import { allResponse, parseOnly, runAll } from "./sync-all";

const gmailOk = { accounts: 1, ok: true, fetched: 2, added: 1 };

describe("runAll", () => {
  it("runs RiseUp (off here) and Gmail", async () => {
    const out = await runAll(createMemoryDb(), {}, vi.fn(), new Date(), true);
    expect(out).toEqual({ riseup: { ok: false, reason: "off" }, gmail: { accounts: 0, ok: true, fetched: 0, added: 0 } });
  });
  it("can run Gmail alone", async () => {
    const f = vi.fn();
    const out = await runAll(createMemoryDb(), { RISEUP_PAT: "t" }, f, new Date(), false, "gmail");
    expect(out.riseup).toEqual({ ok: false, reason: "off" });
    expect(f).not.toHaveBeenCalled();
  });
  it("parses ?source", () => {
    expect([parseOnly("gmail"), parseOnly("x"), parseOnly(null)]).toEqual(["gmail", undefined, undefined]);
  });
  it("has defaults", async () => {
    expect((await runAll(createMemoryDb())).gmail.accounts).toBe(0);
  });
});

describe("allResponse", () => {
  it("200 with counts when everything is fine or off", () => {
    expect(allResponse({ riseup: { ok: true, fetched: 3, added: 1, updated: 0 } as never, gmail: gmailOk })).toEqual({
      status: 200,
      body: { ok: true, riseup: { ok: true, fetched: 3, added: 1, updated: 0 }, gmail: gmailOk },
    });
    expect(allResponse({ riseup: { ok: false, reason: "off" }, gmail: gmailOk }).status).toBe(200);
  });
  it("502 when a source failed", () => {
    expect(allResponse({ riseup: { ok: false, reason: "expired" } as never, gmail: gmailOk })).toMatchObject({
      status: 502,
      body: { ok: false, riseup: { ok: false, reason: "expired" } },
    });
    expect(allResponse({ riseup: { ok: false, reason: "off" }, gmail: { ...gmailOk, ok: false } }).status).toBe(502);
  });
});
