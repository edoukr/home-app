import { describe, expect, it } from "vitest";
import { nextFocus } from "./focus-trap";

describe("nextFocus", () => {
  it.each<[number, number, boolean, number]>([
    [3, 0, false, 1],
    [3, 1, false, 2],
    [3, 2, false, 0],
    [3, 2, true, 1],
    [3, 0, true, 2],
    [3, -1, false, 0],
    [3, -1, true, 2],
    [1, 0, false, 0],
    [1, 0, true, 0],
    [0, -1, false, 0],
  ])("%i things, at %i, back=%s -> %i", (count, at, back, want) => {
    expect(nextFocus(count, at, back)).toBe(want);
  });
});
