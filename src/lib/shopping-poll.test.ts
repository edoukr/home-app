import { describe, expect, it } from "vitest";
import { POLL_MS, shouldPoll, type PollState } from "./shopping-poll";

const base: PollState = { visible: true, focused: true, busy: false, saving: false, lastActionAt: null, now: 100_000 };

describe("shouldPoll", () => {
  it.each<[string, Partial<PollState>, boolean]>([
    ["open and focused", {}, true],
    ["hidden", { visible: false }, false],
    ["not focused", { focused: false }, false],
    ["sheet or add box in use", { busy: true }, false],
    ["a tick is saving", { saving: true }, false],
    ["just ticked", { lastActionAt: 100_000 - 1 }, false],
    ["ticked less than a period ago", { lastActionAt: 100_000 - POLL_MS + 1 }, false],
    ["ticked a full period ago", { lastActionAt: 100_000 - POLL_MS }, true],
  ])("%s", (_name, patch, want) => {
    expect(shouldPoll({ ...base, ...patch })).toBe(want);
  });
});
