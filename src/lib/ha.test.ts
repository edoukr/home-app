import { describe, expect, it, vi } from "vitest";
import { callService, getHistory, getStates, haConfig, type FetchFn } from "./ha";

const CFG = { url: "https://ha.example", token: "tok" };

function respond(status: number, body: unknown): FetchFn {
  return vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));
}

describe("haConfig", () => {
  it("needs both a URL and a real token", () => {
    expect(haConfig({})).toBeNull();
    expect(haConfig({ HA_URL: "https://ha.example" })).toBeNull();
    expect(haConfig({ HA_URL: "https://ha.example", HA_TOKEN: "unset" })).toBeNull();
    expect(haConfig({ HA_URL: " ", HA_TOKEN: "tok" })).toBeNull();
    expect(haConfig({ HA_URL: "https://ha.example//", HA_TOKEN: " tok " })).toEqual(CFG);
  });

  it("reads process.env by default", () => {
    vi.stubEnv("HA_URL", "");
    expect(haConfig()).toBeNull();
    vi.unstubAllEnvs();
  });
});

describe("getStates", () => {
  it("sends the token and keeps only real states", async () => {
    const fetchFn = respond(200, [
      { entity_id: "light.a", state: "on", attributes: {} },
      { entity_id: "light.b", state: "off" },
      { entity_id: 3, state: "on", attributes: {} },
      { entity_id: "light.c", state: 1, attributes: {} },
      { entity_id: "light.d", state: "on", attributes: "x" },
      null,
    ]);
    const res = await getStates(CFG, fetchFn);
    expect(res).toEqual({ ok: true, states: [{ entity_id: "light.a", state: "on", attributes: {} }] });
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url).toBe("https://ha.example/api/states");
    expect(init.method).toBe("GET");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    expect(init.cache).toBe("no-store");
  });

  it("says when the token is refused", async () => {
    expect(await getStates(CFG, respond(401, {}))).toEqual({ ok: false, reason: "auth" });
    expect(await getStates(CFG, respond(403, {}))).toEqual({ ok: false, reason: "auth" });
  });

  it("says the house is down on errors, bad bodies and network failures", async () => {
    expect(await getStates(CFG, respond(502, {}))).toEqual({ ok: false, reason: "down" });
    expect(await getStates(CFG, respond(200, { not: "a list" }))).toEqual({ ok: false, reason: "down" });
    expect(await getStates(CFG, respond(200, "<html>"))).toEqual({ ok: false, reason: "down" });
    const broken: FetchFn = vi.fn(async () => {
      throw new Error("offline");
    });
    expect(await getStates(CFG, broken)).toEqual({ ok: false, reason: "down" });
  });

  it("uses the global fetch by default", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));
    expect(await getStates(CFG)).toEqual({ ok: true, states: [] });
    spy.mockRestore();
  });
});

describe("callService", () => {
  it("posts the data to the service", async () => {
    const fetchFn = respond(200, []);
    const res = await callService(CFG, { domain: "light", service: "turn_on", data: { entity_id: "light.a" } }, fetchFn);
    expect(res).toEqual({ ok: true });
    const [url, init] = vi.mocked(fetchFn).mock.calls[0];
    expect(url).toBe("https://ha.example/api/services/light/turn_on");
    expect(init.method).toBe("POST");
    expect(init.body).toBe('{"entity_id":"light.a"}');
  });

  it("passes failures on", async () => {
    expect(await callService(CFG, { domain: "light", service: "turn_on", data: {} }, respond(401, {}))).toEqual({
      ok: false,
      reason: "auth",
    });
  });

  it("uses the global fetch by default", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]", { status: 200 }));
    expect(await callService(CFG, { domain: "light", service: "turn_on", data: {} })).toEqual({ ok: true });
    spy.mockRestore();
  });
});

describe("getHistory", () => {
  const start = new Date("2026-12-16T10:00:00Z");
  const end = new Date("2026-12-17T10:00:00Z");

  it("asks for states only when attributes are not needed, and keys the lists by entity", async () => {
    const fetchFn = respond(200, [
      [
        { entity_id: "sensor.a", state: "20.5", last_changed: "2026-12-16T10:00:00Z" },
        { state: "21", last_changed: "2026-12-16T11:00:00Z" },
        { nope: true },
      ],
      [{ state: "orphan" }],
      [],
      "not a list",
    ]);
    const res = await getHistory(CFG, { start, end, entities: ["sensor.a", "sensor.b"], attributes: false }, fetchFn);
    expect(res).toEqual({
      ok: true,
      history: {
        "sensor.a": [
          { entity_id: "sensor.a", state: "20.5", last_changed: "2026-12-16T10:00:00Z" },
          { state: "21", last_changed: "2026-12-16T11:00:00Z" },
        ],
      },
    });
    const url = new URL(vi.mocked(fetchFn).mock.calls[0][0]);
    expect(decodeURIComponent(url.pathname)).toBe("/api/history/period/2026-12-16T10:00:00.000Z");
    expect(url.searchParams.get("filter_entity_id")).toBe("sensor.a,sensor.b");
    expect(url.searchParams.get("end_time")).toBe("2026-12-17T10:00:00.000Z");
    expect(url.searchParams.get("significant_changes_only")).toBe("0");
    expect(url.searchParams.has("minimal_response")).toBe(true);
    expect(url.searchParams.has("no_attributes")).toBe(true);
  });

  it("keeps attributes when asked", async () => {
    const fetchFn = respond(200, []);
    expect(await getHistory(CFG, { start, end, entities: ["light.a"], attributes: true }, fetchFn)).toEqual({ ok: true, history: {} });
    const url = new URL(vi.mocked(fetchFn).mock.calls[0][0]);
    expect(url.searchParams.has("minimal_response")).toBe(false);
    expect(url.searchParams.has("no_attributes")).toBe(false);
  });

  it("asks nothing for no entities", async () => {
    const fetchFn = respond(200, []);
    expect(await getHistory(CFG, { start, end, entities: [], attributes: false }, fetchFn)).toEqual({ ok: true, history: {} });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("passes failures on", async () => {
    const q = { start, end, entities: ["sensor.a"], attributes: false };
    expect(await getHistory(CFG, q, respond(401, {}))).toEqual({ ok: false, reason: "auth" });
    expect(await getHistory(CFG, q, respond(404, {}))).toEqual({ ok: false, reason: "down" });
    expect(await getHistory(CFG, q, respond(200, { a: 1 }))).toEqual({ ok: false, reason: "down" });
    expect(await getHistory(CFG, q, respond(200, "<html>"))).toEqual({ ok: false, reason: "down" });
  });

  it("uses the global fetch by default", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("[]"));
    expect(await getHistory(CFG, { start, end, entities: ["sensor.a"], attributes: false })).toEqual({ ok: true, history: {} });
    spy.mockRestore();
  });
});
