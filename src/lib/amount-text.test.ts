import { describe, expect, it } from "vitest";
import { amountText } from "./amount-text";

describe("amountText: how the model (or a person) may write an amount", () => {
  it.each<[unknown, string]>([
    [40, "40"],
    ["40", "40"],
    ["40.5", "40.5"],
    ["40,5", "40.5"],
    [12.5, "12.5"],
    [35.05, "35.05"],
    ["1,234.50", "1234.5"],
    ["1,234", "1234"],
    ["₪40", "40"],
    ["40 ₪", "40"],
    ["40 שקל", "40"],
    ["40 שקלים", "40"],
    ["40 ש״ח", "40"],
    ['40 ש"ח', "40"],
    ["40 שח", "40"],
    ["40 NIS", "40"],
    ["40 ILS", "40"],
    [" 40 ", "40"],
    [0.5, "0.5"],
    ["0.50", "0.5"],
    ["½", ""],
    ["1/2", ""],
    ["חצי", ""],
    ["ארבעים", ""],
    ["", ""],
    ["abc", ""],
    [0, ""],
    [-5, ""],
    [null, ""],
    [undefined, ""],
    [{}, ""],
    [1e9, ""],
  ])("%j -> %j", (input, want) => {
    expect(amountText(input)).toBe(want);
  });
});
