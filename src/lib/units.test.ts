import { describe, expect, it } from "vitest";
import { DEFAULT_UNIT, formatAmount, formatQuantity, isUnit, round2, stepFor, UNITS, withUnit } from "./units";

describe("units", () => {
  it("knows units", () => {
    expect(UNITS).toHaveLength(5);
    expect(DEFAULT_UNIT).toBe("יח׳");
    expect(isUnit("ק״ג")).toBe(true);
    expect(isUnit("מטר")).toBe(false);
  });
  it("steps", () => {
    expect(stepFor("יח׳")).toBe(1);
    expect(stepFor("ק״ג")).toBe(1);
    expect(stepFor("ליטר")).toBe(1);
    expect(stepFor("גרם")).toBe(100);
    expect(stepFor("מ״ל")).toBe(100);
  });
  it("rounds", () => {
    expect(round2(0.1 + 0.2)).toBe(0.3);
  });
  it("formats", () => {
    expect(formatQuantity(1.5)).toBe("1.5");
    expect(formatQuantity(1234)).toBe("1,234");
    expect(formatQuantity(0.1 + 0.2)).toBe("0.3");
    expect(withUnit("2", "יח׳")).toBe("2");
    expect(withUnit("2", "ליטר")).toBe("2 ליטר");
    expect(formatAmount(1.5, "ק״ג")).toBe("1.5 ק״ג");
    expect(formatAmount(750, "גרם")).toBe("750 גרם");
    expect(formatAmount(3, "יח׳")).toBe("3");
  });
});
