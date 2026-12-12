import { describe, expect, it, vi } from "vitest";
import { dispatchWorkflow, secretValue } from "./github-dispatch";

describe("secretValue", () => {
  it.each([
    [undefined, ""],
    ["", ""],
    ["  ", ""],
    ["unset", ""],
    [" tok ", "tok"],
  ])("%s -> %s", (v, out) => expect(secretValue(v)).toBe(out));
});

describe("dispatchWorkflow", () => {
  it("posts to main with the token, with and without inputs", async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }));
    expect(await dispatchWorkflow("a.yml", undefined, { GITHUB_DISPATCH_TOKEN: "t" }, f)).toBe("ok");
    expect(await dispatchWorkflow("a.yml", { x: "1" }, { GITHUB_DISPATCH_TOKEN: "t", GITHUB_API_BASE: "http://gh" }, f)).toBe("ok");
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/edoukr/home-app/actions/workflows/a.yml/dispatches");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer t");
    expect(init.body).toBe('{"ref":"main"}');
    const [url2, init2] = f.mock.calls[1] as unknown as [string, RequestInit];
    expect(url2.startsWith("http://gh/")).toBe(true);
    expect(init2.body).toBe('{"ref":"main","inputs":{"x":"1"}}');
  });
  it("reports no token, a GitHub error and a network error", async () => {
    const f = vi.fn();
    expect(await dispatchWorkflow("a.yml", undefined, { GITHUB_DISPATCH_TOKEN: "unset" }, f)).toBe("no-token");
    expect(f).not.toHaveBeenCalled();
    const bad = vi.fn(async () => new Response(null, { status: 403 }));
    expect(await dispatchWorkflow("a.yml", undefined, { GITHUB_DISPATCH_TOKEN: "t" }, bad)).toBe("failed");
    const boom = vi.fn(async () => {
      throw new Error("x");
    });
    expect(await dispatchWorkflow("a.yml", undefined, { GITHUB_DISPATCH_TOKEN: "t" }, boom)).toBe("failed");
  });
});
