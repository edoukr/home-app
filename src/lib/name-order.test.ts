import { describe, expect, it } from "vitest";
import { compareNames } from "./name-order";

describe("compareNames", () => {
  it.each([
    [["חנות מספר 10", "חנות מספר 2", "חנות מספר 1"], ["חנות מספר 1", "חנות מספר 2", "חנות מספר 10"]],
    [["שופרסל סניף 12", "שופרסל סניף 3"], ["שופרסל סניף 3", "שופרסל סניף 12"]],
    [["סופר 10", "סופר 2", "סופר"], ["סופר", "סופר 2", "סופר 10"]],
    [["Shop 10", "Shop 9"], ["Shop 9", "Shop 10"]],
    [["ב", "א"], ["א", "ב"]],
  ])("sorts %j", (input, want) => {
    expect([...input].sort(compareNames)).toEqual(want);
  });
});
