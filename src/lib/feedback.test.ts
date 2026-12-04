import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  DAILY_LIMIT, FEEDBACK_ERRORS, MAX_TEXT, cleanPath, feedbackBody, feedbackEnabled, feedbackTitle, submitFeedback,
} from "./feedback";

const env = { GITHUB_FEEDBACK_TOKEN: "tok", APP_VERSION: "abc1234" };
const now = new Date("2026-12-04T10:00:00Z");
const okFetch = () =>
  vi.fn(async () => new Response(JSON.stringify({ html_url: "https://github.com/x/1" }), { status: 201 }));
const send = (db: ReturnType<typeof createMemoryDb>, email: string, f: typeof fetch, at = now, e = env) =>
  submitFeedback(db, email, { text: "hi", path: "/" }, e, f, at);

describe("feedbackEnabled", () => {
  it("is off without a real token", () => {
    expect(feedbackEnabled({})).toBe(false);
    expect(feedbackEnabled({ GITHUB_FEEDBACK_TOKEN: " " })).toBe(false);
    expect(feedbackEnabled({ GITHUB_FEEDBACK_TOKEN: "unset" })).toBe(false);
    expect(feedbackEnabled({ GITHUB_FEEDBACK_TOKEN: "ghp_x" })).toBe(true);
  });
  it("reads process.env by default", () => {
    expect(typeof feedbackEnabled()).toBe("boolean");
  });
});

describe("feedbackTitle", () => {
  it("uses the first line", () => expect(feedbackTitle("  שלום\nעוד")).toBe("שלום"));
  it("keeps 70 chars", () => expect(feedbackTitle("א".repeat(70))).toBe("א".repeat(70)));
  it("cuts longer lines to 70 with an ellipsis", () => {
    const t = feedbackTitle("א".repeat(100));
    expect(Array.from(t)).toHaveLength(70);
    expect(t.endsWith("…")).toBe(true);
  });
});

describe("cleanPath / feedbackBody", () => {
  it("keeps app paths, drops the rest", () => {
    expect(cleanPath("/expenses/abc-1")).toBe("/expenses/abc-1");
    expect(cleanPath("https://evil.com")).toBe("/");
    expect(cleanPath("/a b")).toBe("/");
  });
  it("lists text, sender, page and version", () => {
    const body = feedbackBody(" היי ", "דפנה", "/inventory", "v1");
    expect(body).toContain("היי\n");
    expect(body).toContain("דפנה");
    expect(body).toContain("`/inventory`");
    expect(body).toContain("`v1`");
  });
});

describe("submitFeedback", () => {
  it("rejects empty and too long text", async () => {
    const db = createMemoryDb();
    const bad = (text: string) => submitFeedback(db, "a@x.com", { text, path: "/" }, env, okFetch(), now);
    expect(await bad("  ")).toEqual({ ok: false, error: FEEDBACK_ERRORS.empty });
    expect(await bad("א".repeat(MAX_TEXT + 1))).toEqual({ ok: false, error: FEEDBACK_ERRORS.tooLong });
  });

  it("fails without a token and does not call GitHub", async () => {
    const f = okFetch();
    expect(await send(createMemoryDb(), "a@x.com", f, now, {} as typeof env)).toEqual({ ok: false, error: FEEDBACK_ERRORS.failed });
    expect(f).not.toHaveBeenCalled();
  });

  it("creates a labeled issue with the sender's first name", async () => {
    const db = createMemoryDb();
    await db.repo("users").set("d@x.com", { name: "דפנה כהן" });
    const f = okFetch();
    const res = await submitFeedback(db, "d@x.com", { text: "הכפתור קטן\nמאוד", path: "/inventory" }, { ...env, GITHUB_API_BASE: "http://gh.test" }, f, now);
    expect(res).toEqual({ ok: true, url: "https://github.com/x/1" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://gh.test/repos/edoukr/home-app/issues");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer tok");
    const sent = JSON.parse(init.body as string);
    expect(sent.title).toBe("הכפתור קטן");
    expect(sent.labels).toEqual(["feedback"]);
    expect(sent.body).toContain("דפנה");
    expect(sent.body).not.toContain("כהן");
    expect(sent.body).toContain("`abc1234`");
  });

  it("uses GitHub's own API, a dev version and the email name when nothing else is known", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 201 }));
    const res = await send(createMemoryDb(), "d@x.com", f, now, { GITHUB_FEEDBACK_TOKEN: "t" } as typeof env);
    expect(res).toEqual({ ok: true, url: "" });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/edoukr/home-app/issues");
    const body = JSON.parse(init.body as string).body as string;
    expect(body).toContain("`dev`");
    expect(body).toContain("d\n");
  });

  it("reports GitHub errors and network errors", async () => {
    const bad = vi.fn(async () => new Response("no", { status: 403 }));
    expect(await send(createMemoryDb(), "a@x.com", bad)).toEqual({ ok: false, error: FEEDBACK_ERRORS.failed });
    const boom = vi.fn(async () => { throw new Error("down"); });
    expect(await send(createMemoryDb(), "a@x.com", boom)).toEqual({ ok: false, error: FEEDBACK_ERRORS.failed });
  });

  it("allows 20 a day per person, then resets the next day", async () => {
    const db = createMemoryDb();
    const f = okFetch();
    for (let i = 0; i < DAILY_LIMIT; i++) expect((await send(db, "a@x.com", f)).ok).toBe(true);
    expect(await send(db, "a@x.com", f)).toEqual({ ok: false, error: FEEDBACK_ERRORS.limit });
    expect((await send(db, "b@x.com", f)).ok).toBe(true);
    expect((await send(db, "a@x.com", f, new Date("2026-12-05T10:00:00Z"))).ok).toBe(true);
    expect(f).toHaveBeenCalledTimes(DAILY_LIMIT + 2);
  });
});
