import { describe, expect, it } from "vitest";
import { buyLabel, convertQty, lineText, parseLine, qtyLabel, scaleLine, scalePreview, scaleQty, sumQty } from "./meal-amounts";

describe("parseLine", () => {
  it("a line without an amount is just a name", () => {
    expect(parseLine("מלפפון")).toEqual({ name: "מלפפון", qty: null, unit: "יח׳" });
    expect(parseLine("3% חלב")).toEqual({ name: "3% חלב", qty: null, unit: "יח׳" });
    expect(parseLine("0 ביצים").qty).toBeNull();
    expect(parseLine("6").qty).toBeNull();
  });
  it("reads an amount at the start", () => {
    expect(parseLine("6 ביצים")).toEqual({ name: "ביצים", qty: 6, unit: "יח׳" });
    expect(parseLine("  2.5   שמן   זית ")).toEqual({ name: "שמן זית", qty: 2.5, unit: "יח׳" });
    expect(parseLine("6 ביצים אדומות")).toEqual({ name: "ביצים אדומות", qty: 6, unit: "יח׳" });
  });
  it("reads a unit after the amount", () => {
    expect(parseLine("1 ק״ג עגבניות")).toEqual({ name: "עגבניות", qty: 1, unit: "ק״ג" });
    expect(parseLine('1 ק"ג עגבניות').unit).toBe("ק״ג");
    expect(parseLine("500 גרם קמח")).toEqual({ name: "קמח", qty: 500, unit: "גרם" });
    expect(parseLine("2 ליטר חלב").unit).toBe("ליטר");
    expect(parseLine("250 מ״ל שמנת").unit).toBe("מ״ל");
    expect(parseLine("1 קילו בצל").unit).toBe("ק״ג");
    expect(parseLine("1 ק״ג")).toEqual({ name: "ק״ג", qty: 1, unit: "יח׳" });
  });
});

describe("lineText and labels", () => {
  it("writes the line back", () => {
    expect(lineText({ name: "ביצים", qty: 6, unit: "יח׳" })).toBe("6 ביצים");
    expect(lineText({ name: "עגבניות", qty: 1.5, unit: "ק״ג" })).toBe("1.5 ק״ג עגבניות");
    expect(lineText({ name: "מלפפון", qty: null, unit: "יח׳" })).toBe("מלפפון");
    expect(lineText({ name: "קמח", qty: 1000, unit: "גרם" })).toBe("1000 גרם קמח");
  });
  it("labels", () => {
    expect(qtyLabel(6, "יח׳")).toBe("6");
    expect(qtyLabel(1.5, "ק״ג")).toBe("1.5 ק״ג");
    expect(buyLabel(5, "יח׳")).toBe("×5");
    expect(buyLabel(2, "ק״ג")).toBe("2 ק״ג");
  });
});

describe("scaling", () => {
  it("counts round up, units keep one decimal", () => {
    expect(scaleQty(6, "יח׳", 8 / 6)).toBe(8);
    expect(scaleQty(5, "יח׳", 1.5)).toBe(8);
    expect(scaleQty(3, "יח׳", 1)).toBe(3);
    expect(scaleQty(1, "ק״ג", 8 / 6)).toBe(1.3);
    expect(scaleQty(500, "גרם", 1.5)).toBe(750);
  });
  it("scaleLine changes only lines with an amount", () => {
    expect(scaleLine("6 ביצים", 6, 8)).toBe("8 ביצים");
    expect(scaleLine("1 ק״ג עגבניות", 6, 8)).toBe("1.3 ק״ג עגבניות");
    expect(scaleLine("מלפפון", 6, 8)).toBe("מלפפון");
  });
  it("scalePreview lists old and new amounts", () => {
    expect(scalePreview(["6 ביצים", "מלפפון", "1 ק״ג עגבניות"], 6, 8)).toEqual([
      { name: "ביצים", from: "6", to: "8" },
      { name: "עגבניות", from: "1 ק״ג", to: "1.3 ק״ג" },
    ]);
    expect(scalePreview(["מלפפון"], 6, 8)).toEqual([]);
  });
});

describe("units", () => {
  it("converts within a kind only", () => {
    expect(convertQty(1, "ק״ג", "גרם")).toBe(1000);
    expect(convertQty(500, "גרם", "ק״ג")).toBe(0.5);
    expect(convertQty(2, "יח׳", "יח׳")).toBe(2);
    expect(convertQty(1, "ליטר", "מ״ל")).toBe(1000);
    expect(convertQty(1, "ק״ג", "ליטר")).toBeNull();
    expect(convertQty(1, "יח׳", "גרם")).toBeNull();
  });
  it("sums amounts in the unit of the first", () => {
    expect(sumQty([])).toBeNull();
    expect(sumQty([{ qty: 4, unit: "יח׳" }, { qty: 2, unit: "יח׳" }])).toEqual({ qty: 6, unit: "יח׳" });
    expect(sumQty([{ qty: 1, unit: "ק״ג" }, { qty: 500, unit: "גרם" }])).toEqual({ qty: 1.5, unit: "ק״ג" });
    expect(sumQty([{ qty: 1, unit: "ק״ג" }, { qty: 2, unit: "יח׳" }])).toEqual({ qty: 1, unit: "ק״ג" });
  });
});
