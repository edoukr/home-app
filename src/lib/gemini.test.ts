import { describe, expect, it, vi } from "vitest";
import { geminiMediaModel, geminiModel,geminiUrl, METADATA_TOKEN_URL } from "./gemini";

const res = (body: unknown, ok = true, status = 200) => ({ ok, status, json: async () => body }) as Response;
const answer = (text: string) => ({ candidates: [{ content: { parts: [{ text }] } }] });

describe("geminiUrl", () => {
  it("uses the global Vertex host by default", () => {
    expect(geminiUrl({})).toBe(
      "https://aiplatform.googleapis.com/v1/projects/home-management-516617/locations/global/publishers/google/models/gemini-3.5-flash:generateContent",
    );
  });
  it("supports a region, project, model and a test base", () => {
    expect(geminiUrl({ VERTEX_LOCATION: "me-west1", GOOGLE_CLOUD_PROJECT: "p", GEMINI_MODEL: "m" })).toBe(
      "https://me-west1-aiplatform.googleapis.com/v1/projects/p/locations/me-west1/publishers/google/models/m:generateContent",
    );
    expect(geminiUrl({ GEMINI_API_BASE: "http://fake" })).toMatch(/^http:\/\/fake\/v1\/projects\//);
  });
});

describe("geminiModel", () => {
  it("gets a service account token once, asks for JSON and returns the parsed answer", async () => {
    const f = vi.fn(async (url: string) => (url === METADATA_TOKEN_URL ? res({ access_token: "tok" }) : res(answer('{"a":1}'))));
    const model = geminiModel({}, f);
    expect(await model("prompt", "email text")).toEqual({ a: 1 });
    expect(await model("prompt", "email 2")).toEqual({ a: 1 });
    expect(f.mock.calls.filter(([u]) => u === METADATA_TOKEN_URL)).toHaveLength(1);
    const [, init] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    const sent = JSON.parse(init.body as string);
    expect(sent.systemInstruction.parts[0].text).toBe("prompt");
    expect(sent.contents[0].parts[0].text).toBe("email text");
    expect(sent.generationConfig.responseMimeType).toBe("application/json");
  });
  it("skips the token with a test base", async () => {
    const f = vi.fn(async () => res(answer("{}")));
    await geminiModel({ GEMINI_API_BASE: "http://fake" }, f)("p", "t");
    expect(f).toHaveBeenCalledOnce();
    expect(((f.mock.calls[0] as unknown[])[1] as RequestInit).headers).not.toHaveProperty("authorization");
  });
  it("throws when there is no token, Gemini fails or the answer is not JSON", async () => {
    await expect(geminiModel({}, async () => res({}, false))("p", "t")).rejects.toThrow();
    await expect(geminiModel({ GEMINI_API_BASE: "http://f" }, async () => res({}, false, 429))("p", "t")).rejects.toThrow("gemini 429");
    await expect(geminiModel({ GEMINI_API_BASE: "http://f" }, async () => res({}))("p", "t")).rejects.toThrow();
  });
  it("defaults to process.env and fetch", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(res(answer("{}")));
    process.env.GEMINI_API_BASE = "http://fake";
    await geminiModel()("p", "t");
    delete process.env.GEMINI_API_BASE;
    spy.mockRestore();
  });
  it("runs the onCall hook before every call, also when the call fails", async () => {
    const onCall = vi.fn(async () => {});
    const model = geminiModel({ GEMINI_API_BASE: "http://f" }, async () => res({}, false, 500), onCall);
    await expect(model("p", "t")).rejects.toThrow("gemini 500");
    await expect(model("p", "t")).rejects.toThrow("gemini 500");
    expect(onCall).toHaveBeenCalledTimes(2);
  });
});

describe("geminiMediaModel", () => {
  it("sends the recording as inline data and returns the JSON answer", async () => {
    const f = vi.fn(async () => res(answer('{"ok":true}')));
    const out = await geminiMediaModel({ GEMINI_API_BASE: "http://f" }, f)("prompt", "audio/webm", "QUJD");
    expect(out).toEqual({ ok: true });
    const sent = JSON.parse(((f.mock.calls[0] as unknown[])[1] as RequestInit).body as string);
    expect(sent.contents[0].parts[0]).toEqual({ inlineData: { mimeType: "audio/webm", data: "QUJD" } });
    expect(sent.systemInstruction.parts[0].text).toBe("prompt");
  });
  it("defaults to process.env and fetch", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue(res(answer("{}")));
    process.env.GEMINI_API_BASE = "http://fake";
    await geminiMediaModel()("p", "audio/mp4", "AA");
    delete process.env.GEMINI_API_BASE;
    spy.mockRestore();
  });
});
