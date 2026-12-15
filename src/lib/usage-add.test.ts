import { describe, expect, it } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import {
  MAX_ADD_MS,
  USAGE_COLLECTION,
  buildUsage,
  cleanAddMs,
  parseEvent,
  recordAdd,
  type UsageBatch,
} from "./usage-events";

const NOW = new Date("2026-12-04T12:30:00Z");
const MS = NOW.getTime();

describe("cleanAddMs", () => {
  it.each([
    ["4200", 4200],
    [4200.4, 4200],
    ["0", 0],
    [" 15 ", 15],
    [MAX_ADD_MS, MAX_ADD_MS],
    [MAX_ADD_MS + 1, undefined],
    [-1, undefined],
    ["", undefined],
    ["  ", undefined],
    ["abc", undefined],
    [NaN, undefined],
    [null, undefined],
    [undefined, undefined],
    [{}, undefined],
  ])("%j -> %j", (raw, want) => {
    expect(cleanAddMs(raw)).toBe(want);
  });
});

describe("recordAdd", () => {
  it("stores one add event, or nothing without a believable time", async () => {
    const db = createMemoryDb();
    await recordAdd(db, "expense", "null", "dana", NOW);
    await recordAdd(db, "item", undefined, "dana", NOW);
    expect(await db.repo<UsageBatch>(USAGE_COLLECTION).list()).toHaveLength(0);
    await recordAdd(db, "item", "5200", "dana", NOW);
    expect(await db.repo<UsageBatch>(USAGE_COLLECTION).list()).toMatchObject([
      { user: "dana", events: [{ t: "add", kind: "item", ms: 5200, at: MS }] },
    ]);
  });

  it("clients cannot post add events, and the usage summary skips them", () => {
    expect(parseEvent({ t: "add", kind: "item", ms: 5 }, MS)).toBeUndefined();
    const batch: UsageBatch = { id: "1", user: "dana", at: NOW.toISOString(), events: [{ t: "add", kind: "item", ms: 5, at: MS }] };
    expect(buildUsage([batch], "7d", NOW)).toMatchObject({ views: 0, taps: 0, backs: 0 });
  });
});
