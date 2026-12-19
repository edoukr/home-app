import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { APP_JOBS, dueSlots, localNow, runTick, SLOTS } from "./cron-tick";

// Israel is UTC+2 in winter and UTC+3 in summer. 2026-12-13 is a Sunday.
const at = (iso: string) => new Date(iso);
const ids = (d: Date) => dueSlots(d).map((s) => s.id);
const env = { GITHUB_DISPATCH_TOKEN: "t" };

describe("localNow", () => {
  it("uses Israel time, winter and summer", () => {
    expect(localNow(at("2026-12-12T22:30:00Z"))).toEqual({ date: "2026-12-13", minutes: 30 });
    expect(localNow(at("2026-07-01T21:30:00Z"))).toEqual({ date: "2026-07-02", minutes: 30 });
  });
  it("keeps midnight as 00, not 24", () => {
    expect(localNow(at("2026-12-12T22:00:00Z"))).toEqual({ date: "2026-12-13", minutes: 0 });
  });
});

describe("dueSlots", () => {
  it("nothing before the first slot of the day", () => {
    expect(ids(at("2026-12-09T04:29:00Z"))).toEqual([]); // 06:29 local
  });
  it("a slot is due from its time", () => {
    expect(ids(at("2026-12-09T04:30:00Z"))).toEqual(["visual-daily.yml:2026-12-09T06:30"]);
    expect(ids(at("2026-12-09T05:02:00Z")).sort()).toEqual([
      "claude-qa.yml:2026-12-09T07:00",
      "claude-sre.yml:2026-12-09T07:00",
      "visual-daily.yml:2026-12-09T06:30",
    ]);
  });
  it("a late tick still finds the slot, up to 6 hours late", () => {
    expect(ids(at("2026-12-09T10:59:00Z"))).toContain("claude-qa.yml:2026-12-09T07:00"); // 12:59
    expect(ids(at("2026-12-09T11:01:00Z"))).not.toContain("claude-qa.yml:2026-12-09T07:00"); // 13:01
  });
  it("a slot just before midnight is found after midnight", () => {
    expect(ids(at("2026-12-09T18:30:00Z"))).toContain("notify.yml:2026-12-09T20:00"); // 20:30
    expect(ids(at("2026-12-09T22:30:00Z"))).toContain("notify.yml:2026-12-09T20:00"); // 00:30 next day
  });
  it("the weekly slot runs on Sunday only", () => {
    expect(ids(at("2026-12-13T06:00:00Z"))).toContain("claude-product.yml:2026-12-13T08:00");
    expect(ids(at("2026-12-14T06:00:00Z")).join()).not.toContain("claude-product");
  });
  it("summer time moves the UTC time, not the local one", () => {
    expect(ids(at("2026-07-01T04:00:00Z"))).toContain("claude-qa.yml:2026-07-01T07:00");
    expect(ids(at("2026-07-01T03:59:00Z"))).not.toContain("claude-qa.yml:2026-07-01T07:00");
  });
  it("the day the clocks go forward keeps the local time (2026-03-27)", () => {
    expect(ids(at("2026-03-27T03:59:00Z"))).not.toContain("claude-qa.yml:2026-03-27T07:00");
    expect(ids(at("2026-03-27T04:00:00Z"))).toContain("claude-qa.yml:2026-03-27T07:00");
  });
  it("the day the clocks go back keeps the local time (2026-10-25)", () => {
    expect(ids(at("2026-10-25T04:59:00Z"))).not.toContain("claude-qa.yml:2026-10-25T07:00");
    expect(ids(at("2026-10-25T05:00:00Z"))).toContain("claude-qa.yml:2026-10-25T07:00");
  });
  it("takes a custom table", () => {
    expect(dueSlots(at("2026-12-09T10:10:00Z"), [{ workflow: "x.yml", hour: 12, minute: 5 }])).toEqual([
      { workflow: "x.yml", id: "x.yml:2026-12-09T12:05" },
    ]);
  });
  it("every workflow in the table has a .yml name", () => {
    expect(SLOTS.every((s) => s.workflow.endsWith(".yml"))).toBe(true);
  });
});

const names = (f: ReturnType<typeof vi.fn>) => f.mock.calls.map((c) => (c[0] as string).split("/workflows/")[1].split("/")[0]);
const okFetch = () => vi.fn(async () => new Response(null, { status: 204 }));

describe("runTick", () => {
  it("starts only the queue when nothing is due", async () => {
    const f = okFetch();
    const r = await runTick(createMemoryDb(), at("2026-12-09T03:00:00Z"), env, f, []);
    expect(r).toEqual({ queue: "ok", fired: [], failed: [] });
    expect(names(f)).toEqual(["build-queue.yml"]);
  });
  it("fires a due slot once, even when the tick is repeated", async () => {
    const db = createMemoryDb();
    const f = okFetch();
    expect((await runTick(db, at("2026-12-09T04:35:00Z"), env, f, [])).fired).toEqual(["visual-daily.yml:2026-12-09T06:30"]);
    expect((await runTick(db, at("2026-12-09T04:40:00Z"), env, f, [])).fired).toEqual([]);
    expect(names(f)).toEqual(["build-queue.yml", "visual-daily.yml", "build-queue.yml"]);
  });
  it("a missed slot runs on the next tick, not twice", async () => {
    const db = createMemoryDb();
    const f = okFetch();
    await runTick(db, at("2026-12-09T03:00:00Z"), env, f, []);
    expect((await runTick(db, at("2026-12-09T08:00:00Z"), env, f, [])).fired).toContain("claude-qa.yml:2026-12-09T07:00");
    expect((await runTick(db, at("2026-12-09T08:05:00Z"), env, f, [])).fired).toEqual([]);
  });
  it("tomorrow's slot is a new slot", async () => {
    const db = createMemoryDb();
    const f = okFetch();
    await runTick(db, at("2026-12-09T04:35:00Z"), env, f, []);
    expect((await runTick(db, at("2026-12-10T04:35:00Z"), env, f, [])).fired).toEqual(["visual-daily.yml:2026-12-10T06:30"]);
  });
  it("a failed dispatch is retried on the next tick", async () => {
    const db = createMemoryDb();
    let up = false;
    const f = vi.fn(async (url: string) => new Response(null, { status: url.includes("visual") && !up ? 500 : 204 }));
    const first = await runTick(db, at("2026-12-09T04:35:00Z"), env, f, []);
    expect(first).toEqual({ queue: "ok", fired: [], failed: ["visual-daily.yml:2026-12-09T06:30"] });
    up = true;
    expect((await runTick(db, at("2026-12-09T04:40:00Z"), env, f, [])).fired).toEqual(["visual-daily.yml:2026-12-09T06:30"]);
  });
  it("without a token nothing stays marked", async () => {
    const db = createMemoryDb();
    const r = await runTick(db, at("2026-12-09T04:35:00Z"), {}, vi.fn(), []);
    expect(r.queue).toBe("no-token");
    expect(r.failed).toEqual(["visual-daily.yml:2026-12-09T06:30"]);
    expect(await db.repo("cron_slots").list()).toEqual([]);
  });
  it("uses the current time by default", async () => {
    const r = await runTick(createMemoryDb(), undefined, {}, vi.fn());
    expect(r.queue).toBe("no-token");
  });
  it("runs a due app job once, and again on the next tick when it failed", async () => {
    const db = createMemoryDb();
    const seen: unknown[] = [];
    const run = vi.fn(async (d: unknown) => seen.push(d) > 1);
    const jobs = [{ workflow: "job", hour: 3, minute: 0, run }];
    const first = await runTick(db, at("2026-12-09T01:05:00Z"), env, okFetch(), jobs);
    expect(first).toEqual({ queue: "ok", fired: [], failed: ["job:2026-12-09T03:00"] });
    expect((await runTick(db, at("2026-12-09T01:10:00Z"), env, okFetch(), jobs)).fired).toEqual(["job:2026-12-09T03:00"]);
    expect((await runTick(db, at("2026-12-09T01:15:00Z"), env, okFetch(), jobs)).fired).toEqual([]);
    expect(run).toHaveBeenCalledTimes(2);
    expect(seen[0]).toBe(db);
  });
  it("the usage sheet runs at 03:00", () => {
    expect(APP_JOBS.map((j) => dueSlots(at("2026-12-09T01:00:00Z"), [j])[0]?.id)).toEqual(["usage-sheet:2026-12-09T03:00"]);
  });
});
