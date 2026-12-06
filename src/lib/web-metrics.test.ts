import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import {
  COLLECTION,
  KEEP_DAYS,
  MAX_ERRORS_SHOWN,
  MAX_MESSAGE,
  MAX_PAGE,
  PRUNE_BATCH,
  buildErrors,
  buildSpeed,
  cleanMessage,
  cleanPage,
  createLimiter,
  ingest,
  loadTimeText,
  loadWebView,
  MAX_READ,
  p75,
  parseReport,
  rateLcp,
  recordMetric,
  userLabel,
  type WebMetric,
} from "./web-metrics";

const NOW = new Date("2026-12-04T12:30:00Z"); // 14:30 in Jerusalem
const metric = (over: Partial<WebMetric> = {}): Omit<WebMetric, "id"> => ({
  type: "LCP",
  value: 1000,
  message: "",
  page: "/",
  user: "עדו",
  at: NOW.toISOString(),
  ...over,
});
const doc = (over: Partial<WebMetric> = {}): WebMetric => ({ id: "m", ...metric(over) });
const allow = () => createLimiter(1000);

describe("cleaning", () => {
  it("keeps the path only and folds ids", () => {
    expect(cleanPage("/expenses?x=1#top")).toBe("/expenses");
    expect(cleanPage("/expenses/123")).toBe("/expenses/:id");
    expect(cleanPage("/projects/ab12cd34ef56gh")).toBe("/projects/:id");
    expect(cleanPage("/settings/stores")).toBe("/settings/stores");
    expect(cleanPage("/" + "a".repeat(300))).toHaveLength(MAX_PAGE);
    expect(cleanPage("nope")).toBe("/");
    expect(cleanPage(5)).toBe("/");
  });

  it("trims messages to one short line", () => {
    expect(cleanMessage("  a \n\n b  ")).toBe("a b");
    expect(cleanMessage("x".repeat(500))).toHaveLength(MAX_MESSAGE);
    expect(cleanMessage(undefined)).toBe("");
  });

  it("never shows an email", () => {
    expect(userLabel("ido@example.com")).toBe("ido");
    expect(userLabel("a".repeat(40) + "@x.com")).toHaveLength(20);
  });
});

describe("parseReport", () => {
  it("accepts a vital", () => {
    expect(parseReport({ type: "LCP", value: 1234.56789, page: "/a?b=1", extra: "x" })).toEqual({
      type: "LCP",
      value: 1234.568,
      message: "",
      page: "/a",
    });
  });

  it("accepts an error with a message", () => {
    expect(parseReport({ type: "error", message: " boom ", page: "/a" })).toEqual({ type: "error", value: 0, message: "boom", page: "/a" });
  });

  it("rejects bad input", () => {
    const bad = [null, "x", 3, {}, { type: "FID", value: 1 }, { type: "error", message: "  " }, { type: "LCP" }, { type: "LCP", value: -1 }, { type: "LCP", value: NaN }];
    for (const b of bad) expect(parseReport(b)).toBeUndefined();
  });
});

describe("createLimiter", () => {
  it("allows the limit per person per window", () => {
    const limiter = createLimiter(2, 1000);
    expect(limiter("a", 0)).toBe(true);
    expect(limiter("a", 10)).toBe(true);
    expect(limiter("a", 20)).toBe(false);
    expect(limiter("b", 20)).toBe(true);
    expect(limiter("a", 1000)).toBe(true);
  });

  it("has defaults", () => {
    expect(createLimiter()("a", 0)).toBe(true);
  });
});

describe("recordMetric", () => {
  it("stores the report with a short name and prunes old ones", async () => {
    const db = createMemoryDb();
    const repo = db.repo<WebMetric>(COLLECTION);
    const old = new Date(NOW.getTime() - (KEEP_DAYS + 1) * 86_400_000).toISOString();
    for (let i = 0; i < PRUNE_BATCH + 2; i++) await repo.create(metric({ at: old }));
    await recordMetric(db, { type: "LCP", value: 5, message: "", page: "/" }, "ido@example.com", NOW);
    const left = await repo.list();
    expect(left.filter((m) => m.at === NOW.toISOString())).toEqual([expect.objectContaining({ user: "ido", value: 5 })]);
    expect(left.filter((m) => m.at === old)).toHaveLength(2);
  });

  it("never throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const broken = {
      repo: () => {
        throw new Error("down");
      },
    } as unknown as Db;
    const odd = {
      repo: () => {
        throw "x";
      },
    } as unknown as Db;
    const report = { type: "LCP", value: 1, message: "", page: "/" } as const;
    await recordMetric(broken, report, "a@b", NOW);
    await recordMetric(odd, report, "a@b", NOW);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe("ingest", () => {
  const body = JSON.stringify({ type: "LCP", value: 900, page: "/" });

  it("needs a signed-in user", async () => {
    expect(await ingest(createMemoryDb(), null, body, allow(), NOW)).toBe(401);
  });

  it("stores a valid report", async () => {
    const db = createMemoryDb();
    expect(await ingest(db, "a@b.c", body, allow(), NOW)).toBe(204);
    expect(await db.repo(COLLECTION).list()).toHaveLength(1);
  });

  it("defaults the time to now", async () => {
    expect(await ingest(createMemoryDb(), "a@b.c", body, allow())).toBe(204);
  });

  it("rejects bad JSON and bad reports", async () => {
    expect(await ingest(createMemoryDb(), "a@b.c", "{", allow(), NOW)).toBe(400);
    expect(await ingest(createMemoryDb(), "a@b.c", "{}", allow(), NOW)).toBe(400);
  });

  it("rate limits a loop", async () => {
    const db = createMemoryDb();
    const limiter = createLimiter(2, 60_000);
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push(await ingest(db, "a@b.c", body, limiter, NOW));
    expect(codes).toEqual([204, 204, 429, 429]);
    expect(await db.repo(COLLECTION).list()).toHaveLength(2);
  });
});

describe("speed", () => {
  it("rates by Google's limits", () => {
    expect(rateLcp(2500)).toBe("good");
    expect(rateLcp(2501)).toBe("needs-work");
    expect(rateLcp(4000)).toBe("needs-work");
    expect(rateLcp(4001)).toBe("poor");
  });

  it("p75 is nearest rank", () => {
    expect(p75([100])).toBe(100);
    expect(p75([400, 100, 300, 200])).toBe(300);
  });

  it("formats time", () => {
    expect(loadTimeText(850.4)).toBe("850 מ״ש");
    expect(loadTimeText(1840)).toBe("1.8 שנ׳");
  });

  it("lists pages slowest first, LCP only", () => {
    const rows = buildSpeed([
      doc({ page: "/fast", value: 800 }),
      doc({ page: "/slow", value: 4500 }),
      doc({ page: "/slow", value: 5000 }),
      doc({ page: "/mid", value: 3000 }),
      doc({ page: "/a-tie", value: 3000 }),
      doc({ page: "/fast", type: "INP", value: 9999 }),
    ]);
    expect(rows.map((r) => [r.page, r.rating, r.samples])).toEqual([
      ["/slow", "poor", 2],
      ["/a-tie", "needs-work", 1],
      ["/mid", "needs-work", 1],
      ["/fast", "good", 1],
    ]);
    expect(rows[0]).toMatchObject({ text: "5 שנ׳", ratingText: "איטי" });
  });
});

describe("errors", () => {
  it("shows the newest 20, newest first, errors only", () => {
    const many = Array.from({ length: 25 }, (_, i) =>
      doc({ id: `e${i}`, type: "error", message: `m${i}`, at: new Date(NOW.getTime() - i * 60_000).toISOString() }),
    );
    const rows = buildErrors([doc(), ...many], NOW);
    expect(rows).toHaveLength(MAX_ERRORS_SHOWN);
    expect(rows[0]).toEqual({ id: "e0", message: "m0", page: "/", user: "עדו", time: "היום 14:30" });
    expect(rows[1].message).toBe("m1");
  });
});

describe("loadWebView", () => {
  it("builds both sections", async () => {
    const db = createMemoryDb();
    const repo = db.repo<WebMetric>(COLLECTION);
    await repo.create(metric({ page: "/x", value: 3000 }));
    await repo.create(metric({ type: "error", message: "boom" }));
    const view = await loadWebView(db, NOW);
    expect(view.speed.map((s) => s.page)).toEqual(["/x"]);
    expect(view.errors.map((e) => e.message)).toEqual(["boom"]);
  });

  it("reads the newest reports when there are more than it can read", async () => {
    const db = createMemoryDb();
    const repo = db.repo<WebMetric>(COLLECTION);
    for (let i = 0; i < MAX_READ; i++) await repo.create(metric({ page: "/old", value: 100, at: "2026-11-01T00:00:00.000Z" }));
    await repo.create(metric({ page: "/new", value: 9000, at: "2026-12-01T00:00:00.000Z" }));
    const view = await loadWebView(db, NOW);
    expect(view.speed[0].page).toBe("/new");
  });

  it("defaults now", async () => {
    expect(await loadWebView(createMemoryDb())).toEqual({ speed: [], errors: [] });
  });
});
