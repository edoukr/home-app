import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  NoAccessError,
  cloudMonitoring,
  countText,
  latencyText,
  loadCostView,
  loadServerView,
  monitoringUrl,
  parsePeriod,
  percentText,
  sparkPoints,
  toBuckets,
  type MetricQuery,
  type MetricSource,
} from "@/lib/monitoring";

const NOW = new Date("2026-12-04T12:00:00.000Z");
const Q: MetricQuery = { metric: "requests", start: "2026-12-04T09:00:00.000Z", end: "2026-12-04T12:00:00.000Z", bucketSeconds: 3600 };

describe("parsePeriod", () => {
  it("accepts the three periods and defaults to 24h", () => {
    expect(parsePeriod("7d")).toBe("7d");
    expect(parsePeriod("30d")).toBe("30d");
    expect(parsePeriod("x")).toBe("24h");
    expect(parsePeriod(undefined)).toBe("24h");
  });
});

describe("text helpers", () => {
  it("formats counts, shares and latency", () => {
    expect(countText(1234.4)).toBe("1,234");
    expect(percentText(0)).toBe("0%");
    expect(percentText(0.004)).toBe("0.4%");
    expect(percentText(0.12)).toBe("12%");
    expect(latencyText(null)).toBe("—");
    expect(latencyText(84.6)).toBe("85 מ״ש");
    expect(latencyText(1234)).toBe("1.2 שנ׳");
  });
});

describe("monitoringUrl", () => {
  it("uses the real API and project by default", () => {
    const url = monitoringUrl({}, Q);
    expect(url).toContain("https://monitoring.googleapis.com/v3/projects/home-management-516617/timeSeries?");
    const params = new URL(url).searchParams;
    expect(params.get("filter")).toContain('metric.type="run.googleapis.com/request_count"');
    expect(params.get("filter")).toContain('service_name="home-app"');
    expect(params.get("aggregation.alignmentPeriod")).toBe("3600s");
  });
  it("takes the base and project from env and filters 5xx for errors", () => {
    const url = monitoringUrl({ MONITORING_API_BASE: "http://x", GOOGLE_CLOUD_PROJECT: "p" }, { ...Q, metric: "errors" });
    expect(url.startsWith("http://x/v3/projects/p/timeSeries?")).toBe(true);
    expect(new URL(url).searchParams.get("filter")).toContain('response_code_class="5xx"');
  });
});

describe("toBuckets", () => {
  it("places points by end time and reads each value kind", () => {
    const at = (h: number) => ({ interval: { endTime: `2026-12-04T${String(h).padStart(2, "0")}:00:00.000Z` } });
    const out = toBuckets(
      [
        { ...at(10), value: { int64Value: "5" } },
        at(11),
        { ...at(11), value: { doubleValue: 2.5 } },
        { ...at(12), value: { distributionValue: {} } },
        { ...at(12), value: { distributionValue: { count: "3" } } },
        { ...at(8), value: { int64Value: "9" } },
        { ...at(13), value: { int64Value: "9" } },
        { value: { int64Value: "9" } },
      ],
      Q,
    );
    expect(out).toEqual([5, 2.5, 3]);
  });
  it("has at least one bucket", () => {
    expect(toBuckets([], { ...Q, end: Q.start })).toEqual([null]);
  });
});

describe("cloudMonitoring", () => {
  const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });
  const series = { timeSeries: [{ points: [{ interval: { endTime: "2026-12-04T10:00:00.000Z" }, value: { int64Value: "4" } }] }] };

  it("gets a token once, then reads the series", async () => {
    const calls: { url: string; auth?: string }[] = [];
    const source = cloudMonitoring({}, async (url, init) => {
      const auth = (init?.headers as Record<string, string> | undefined)?.authorization;
      calls.push({ url, auth });
      return url.includes("metadata") ? json(200, { access_token: "tok" }) : json(200, series);
    });
    expect(await source(Q)).toEqual([4, null, null]);
    await source(Q);
    expect(calls.filter((c) => c.url.includes("metadata"))).toHaveLength(1);
    expect(calls.at(-1)?.auth).toBe("Bearer tok");
  });
  it("skips the token for a test base and handles an empty answer", async () => {
    const source = cloudMonitoring({ MONITORING_API_BASE: "http://fake" }, async (url, init) => {
      expect(url.startsWith("http://fake/")).toBe(true);
      expect(init?.headers).toEqual({});
      return json(200, {});
    });
    expect(await source(Q)).toEqual([null, null, null]);
  });
  it("no token is no access", async () => {
    await expect(cloudMonitoring({}, async () => json(500))(Q)).rejects.toBeInstanceOf(NoAccessError);
    await expect(
      cloudMonitoring({}, async () => {
        throw new Error("offline");
      })(Q),
    ).rejects.toBeInstanceOf(NoAccessError);
  });
  it("401 and 403 are no access, other errors are errors", async () => {
    const ok = (status: number) => cloudMonitoring({ MONITORING_API_BASE: "http://f" }, async () => json(status));
    await expect(ok(403)(Q)).rejects.toBeInstanceOf(NoAccessError);
    await expect(ok(401)(Q)).rejects.toBeInstanceOf(NoAccessError);
    const err = await ok(500)(Q).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect(err).not.toBeInstanceOf(NoAccessError);
  });
});

describe("loadServerView", () => {
  const fake: MetricSource = async (q) => {
    const n = Math.round((Date.parse(q.end) - Date.parse(q.start)) / (q.bucketSeconds * 1000));
    const fill = (f: (i: number) => number | null) => Array.from({ length: n }, (_, i) => f(i));
    switch (q.metric) {
      case "requests":
        return fill((i) => (i === 0 ? null : i === 1 ? 0 : 100));
      case "errors":
        return fill((i) => (i === 2 ? 5 : null));
      case "latency50":
        return fill(() => 80);
      case "latency95":
        return fill(() => 900);
      default:
        return fill((i) => (i === 3 ? 2 : null));
    }
  };

  it("builds the tiles", async () => {
    const view = await loadServerView(fake, "24h", NOW);
    if (view.status !== "ok") throw new Error("expected ok");
    const by = Object.fromEntries(view.tiles.map((t) => [t.key, t]));
    expect(by.requests.value).toBe("2,200");
    expect(by.errors.value).toBe("0.2%");
    expect(by.errors.bad).toBe(false);
    expect(by.errors.series.slice(0, 4)).toEqual([null, 0, 0.05, 0]);
    expect(by.p50.value).toBe("80 מ״ש");
    expect(by.p95.value).toBe("900 מ״ש");
    expect(by.starts.value).toBe("2");
    expect(by.requests.series).toHaveLength(24);
  });
  it("uses the bucket size of the period", async () => {
    const view = await loadServerView(fake, "7d", NOW);
    if (view.status !== "ok") throw new Error("expected ok");
    expect(view.tiles[0].series).toHaveLength(28);
    const month = await loadServerView(fake, "30d", NOW);
    if (month.status !== "ok") throw new Error("expected ok");
    expect(month.tiles[0].series).toHaveLength(30);
  });
  it("flags many errors, and shows dashes without data", async () => {
    const bad: MetricSource = async (q) => (q.metric === "errors" ? [5] : q.metric === "requests" ? [100] : [null]);
    const view = await loadServerView(bad, "24h", NOW);
    if (view.status !== "ok") throw new Error("expected ok");
    expect(view.tiles[1].bad).toBe(true);
    expect(view.tiles[2].value).toBe("—");
    const quiet = await loadServerView(async () => [], "24h", NOW);
    if (quiet.status !== "ok") throw new Error("expected ok");
    expect(quiet.tiles[0].value).toBe("0");
    expect(quiet.tiles[1].value).toBe("0%");
    expect(quiet.tiles[2].value).toBe("—");
  });
  it("reports no access and errors", async () => {
    expect(await loadServerView(async () => { throw new NoAccessError("x"); }, "24h", NOW)).toEqual({ status: "no-access" });
    expect(await loadServerView(async () => { throw new Error("x"); }, "24h", NOW)).toEqual({ status: "error" });
  });
  it("defaults to now", async () => {
    expect((await loadServerView(async () => [1], "24h")).status).toBe("ok");
  });
});

describe("sparkPoints", () => {
  it("scales to the box", () => {
    expect(sparkPoints([0, 10], 100, 20, 0)).toBe("0.0,20.0 100.0,0.0");
    expect(sparkPoints([null, 5, 10], 100, 20, 0)).toBe("0.0,20.0 50.0,10.0 100.0,0.0");
  });
  it("handles one point, all zero and none", () => {
    expect(sparkPoints([3], 100, 20, 0)).toBe("50.0,0.0");
    expect(sparkPoints([0, 0], 100, 20, 0)).toBe("0.0,20.0 100.0,20.0");
    expect(sparkPoints([])).toBe("");
    expect(sparkPoints([1, 2])).toContain(",");
  });
});

describe("loadCostView", () => {
  it("says so when there is no data", async () => {
    const view = await loadCostView(createMemoryDb());
    expect(view.status).toBe("missing");
    const partial = createMemoryDb();
    await partial.repo("ops").set("budget", { budgetAmount: 75 });
    expect((await loadCostView(partial)).status).toBe("missing");
  });
  it("shows spend, budget and date", async () => {
    const db = createMemoryDb();
    await db.repo("ops").set("budget", { costAmount: 12.5, budgetAmount: 75, updatedAt: "2026-12-03T10:00:00.000Z" });
    expect(await loadCostView(db)).toEqual({ status: "ok", text: "₪12.50 מתוך ₪75", percent: 17, updated: "עודכן ב־03/12/2026", over: false });
  });
  it("uses the default budget, caps the bar, tolerates a bad date", async () => {
    const db = createMemoryDb();
    await db.repo("ops").set("budget", { costAmount: 100, budgetAmount: 0, updatedAt: "nope" });
    expect(await loadCostView(db)).toEqual({ status: "ok", text: "₪100 מתוך ₪75", percent: 100, updated: "", over: true });
    const bare = createMemoryDb();
    await bare.repo("ops").set("budget", { costAmount: 0 });
    expect((await loadCostView(bare)).status).toBe("ok");
  });
});
