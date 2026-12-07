import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import { WEEKS_SHOWN, buildMeasures, durationText, loadMeasures, median, percentText, weekStartOf } from "./measures";
import type { UsageBatch, UsageEvent } from "./usage-events";

// Thursday 2026-12-03 in Jerusalem. Its week starts Sunday 2026-11-29.
const NOW = new Date("2026-12-03T10:00:00Z");
const at = (iso: string) => new Date(iso).getTime();
const batch = (user: string, events: UsageEvent[]): UsageBatch => ({ id: user, user, at: "", events });
const view = (from: string, when: string): UsageEvent => ({ t: "view", path: "/x", from, at: at(when) });

describe("weekStartOf", () => {
  it.each([
    ["2026-12-05", "2026-11-29"], // Saturday
    ["2026-11-29", "2026-11-29"], // Sunday
    ["2026-12-03", "2026-11-29"],
    ["2026-12-06", "2026-12-06"],
    ["2027-01-01", "2026-12-27"], // across the year
  ])("%s -> %s", (date, start) => expect(weekStartOf(date)).toBe(start));
});

describe("texts", () => {
  it.each([
    [null, "—"],
    [0, "0 שנ׳"],
    [4200, "4 שנ׳"],
    [59_400, "59 שנ׳"],
    [65_000, "1:05 דק׳"],
    [600_000, "10:00 דק׳"],
  ])("durationText(%j) = %s", (ms, text) => expect(durationText(ms)).toBe(text));

  it("percentText", () => {
    expect(percentText(null)).toBe("—");
    expect(percentText(0)).toBe("0%");
    expect(percentText(62)).toBe("62%");
  });

  it("median", () => {
    expect(median([])).toBeNull();
    expect(median([5])).toBe(5);
    expect(median([9, 1, 5])).toBe(5);
    expect(median([1, 2, 4, 9])).toBe(3);
  });
});

describe("buildMeasures", () => {
  it("gives the last weeks, this week first, all empty without data", () => {
    const weeks = buildMeasures({ batches: [], expenses: [], uses: [] }, NOW);
    expect(weeks.map((w) => w.start)).toEqual(["2026-11-29", "2026-11-22", "2026-11-15", "2026-11-08"]);
    expect(weeks[0]).toEqual({
      start: "2026-11-29",
      label: "שבוע מ-29/11/2026",
      opens: [],
      expenses: { total: 0, auto: 0, percent: null },
      adds: { count: 0, medianMs: null },
      surprises: 0,
    });
  });

  it("1: opens are page loads, per person per week; people with none show 0", () => {
    const weeks = buildMeasures(
      {
        batches: [
          batch("dana", [view("", "2026-12-01T08:00:00Z"), view("/", "2026-12-01T08:00:05Z"), view("", "2026-12-02T08:00:00Z")]),
          batch("yossi", [view("", "2026-11-24T08:00:00Z")]),
        ],
        expenses: [],
        uses: [],
      },
      NOW,
    );
    expect(weeks[0].opens).toEqual([{ user: "dana", count: 2 }, { user: "yossi", count: 0 }]);
    expect(weeks[1].opens).toEqual([{ user: "dana", count: 0 }, { user: "yossi", count: 1 }]);
  });

  it("the week changes at Sunday midnight in Jerusalem, not UTC", () => {
    // Saturday 23:30 UTC is already Sunday 01:30 in Jerusalem.
    const weeks = buildMeasures(
      { batches: [batch("dana", [view("", "2026-12-05T23:30:00Z")])], expenses: [], uses: [] },
      new Date("2026-12-07T10:00:00Z"),
    );
    expect(weeks[0].start).toBe("2026-12-06");
    expect(weeks[0].opens).toEqual([{ user: "dana", count: 1 }]);
    expect(weeks[1].opens).toEqual([{ user: "dana", count: 0 }]);
  });

  it("2: share of expenses not typed; old ones without a source are manual", () => {
    const weeks = buildMeasures(
      {
        batches: [],
        expenses: [
          { createdAt: "2026-12-01T08:00:00Z", source: "riseup" },
          { createdAt: "2026-12-01T09:00:00Z", source: "gmail" },
          { createdAt: "2026-12-01T10:00:00Z", source: "manual" },
          { createdAt: "2026-12-02T10:00:00Z" },
          { createdAt: "2026-11-25T10:00:00Z", source: "gmail" },
        ],
        uses: [],
      },
      NOW,
    );
    expect(weeks[0].expenses).toEqual({ total: 4, auto: 2, percent: 50 });
    expect(weeks[1].expenses).toEqual({ total: 1, auto: 1, percent: 100 });
    expect(weeks[2].expenses.percent).toBeNull();
  });

  it("3: median time from open to added", () => {
    const add = (ms: number, when: string): UsageEvent => ({ t: "add", kind: "expense", ms, at: at(when) });
    const weeks = buildMeasures(
      {
        batches: [batch("dana", [add(8000, "2026-12-01T08:00:00Z"), add(4000, "2026-12-01T09:00:00Z"), add(20_000, "2026-12-02T09:00:00Z")])],
        expenses: [],
        uses: [],
      },
      NOW,
    );
    expect(weeks[0].adds).toEqual({ count: 3, medianMs: 8000 });
  });

  it("4: only נגמר uses flagged as a surprise count", () => {
    const weeks = buildMeasures(
      {
        batches: [],
        expenses: [],
        uses: [
          { at: "2026-12-01T08:00:00Z", kind: "out", surprise: true },
          { at: "2026-12-01T08:00:00Z", kind: "out" },
          { at: "2026-12-01T08:00:00Z" },
          { at: "2026-11-24T08:00:00Z", kind: "out", surprise: true },
        ],
      },
      NOW,
    );
    expect(weeks.map((w) => w.surprises)).toEqual([1, 1, 0, 0]);
  });
});

describe("loadMeasures", () => {
  it("reads batches, expenses and uses of the weeks", async () => {
    const db = createMemoryDb();
    await db.repo("usage-events").create({
      user: "dana",
      at: "2026-12-01T08:00:00.000Z",
      events: [view("", "2026-12-01T08:00:00Z"), { t: "add", kind: "item", ms: 3000, at: at("2026-12-01T08:00:01Z") }],
    });
    await db.repo("usage-events").create({ user: "old", at: "2026-01-01T08:00:00.000Z", events: [] });
    await db.repo("expenses").create({ createdAt: "2026-12-01T08:00:00.000Z", source: "gmail" });
    await db.repo("inventory-uses").create({ itemId: "a", at: "2026-12-02T08:00:00.000Z", kind: "out", surprise: true });
    const weeks = await loadMeasures(db, NOW);
    expect(weeks[0]).toMatchObject({
      opens: [{ user: "dana", count: 1 }],
      expenses: { total: 1, auto: 1, percent: 100 },
      adds: { count: 1, medianMs: 3000 },
      surprises: 1,
    });
  });

  it("defaults to now", async () => {
    expect(await loadMeasures(createMemoryDb())).toHaveLength(WEEKS_SHOWN);
  });
});
