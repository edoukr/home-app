import { describe, expect, it } from "vitest";
import { firstErrorField, saveLabel } from "./save-status";

describe("saveLabel", () => {
  it.each([
    [{ pending: true, saved: false }, "שומר…"],
    [{ pending: true, saved: true }, "שומר…"],
    [{ pending: false, saved: true }, "נשמר"],
    [{ pending: false, saved: false }, ""],
  ])("%j -> %s", (s, label) => expect(saveLabel(s)).toBe(label));
});

describe("firstErrorField", () => {
  const order = ["soonDays", "windowDays"];
  it.each([
    [{}, undefined],
    [{ soonDays: undefined }, undefined],
    [{ windowDays: "x" }, "windowDays"],
    [{ soonDays: "a", windowDays: "b" }, "soonDays"],
    [{ other: "z" }, undefined],
  ])("%j -> %s", (errors, name) => expect(firstErrorField(errors, order)).toBe(name));
});
