import { describe, expect, it } from "vitest";
import { buyLabel, convertQty, lineText, parseLine, qtyLabel, scaleLine, scalePreview, scaleQty, scalePreviewByDish, sumQty } from "./meal-amounts";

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
    expect(parseLine("1 ק״ג")).toEqual({ name: "1 ק״ג", qty: null, unit: "יח׳" });
  });

  // Every way people write an amount: before or after the name, digits or words, with or without a unit.
  it.each([
    ["שמן ליטר", "שמן", 1, "ליטר"],
    ["ליטר שמן", "שמן", 1, "ליטר"],
    ["שמן 2 ליטר", "שמן", 2, "ליטר"],
    ["שמן זית 1 ליטר", "שמן זית", 1, "ליטר"],
    ["ביצים 6", "ביצים", 6, "יח׳"],
    ["ביצים x6", "ביצים", 6, "יח׳"],
    ["ביצים ×6", "ביצים", 6, "יח׳"],
    ["6x ביצים", "ביצים", 6, "יח׳"],
    ["שש ביצים", "ביצים", 6, "יח׳"],
    ["ביצים שש", "ביצים", 6, "יח׳"],
    ["תריסר ביצים", "ביצים", 12, "יח׳"],
    ["2-3 בצלים", "בצלים", 3, "יח׳"],
    ["2 וחצי ביצים", "ביצים", 2.5, "יח׳"],
    ["חצי קילו בשר טחון", "בשר טחון", 0.5, "ק״ג"],
    ["בשר טחון חצי קילו", "בשר טחון", 0.5, "ק״ג"],
    ["קילו וחצי עגבניות", "עגבניות", 1.5, "ק״ג"],
    ["עגבניות קילו וחצי", "עגבניות", 1.5, "ק״ג"],
    ["1 קילו וחצי עגבניות", "עגבניות", 1.5, "ק״ג"],
    ["עגבניות קילו", "עגבניות", 1, "ק״ג"],
    ["קמח 500 גרם", "קמח", 500, "גרם"],
    ["500 גר קמח", "קמח", 500, "גרם"],
    ["500 גרמים קמח", "קמח", 500, "גרם"],
    ["1 קילוגרם סוכר", "סוכר", 1, "ק״ג"],
    ["2 kg סוכר", "סוכר", 2, "ק״ג"],
    ["1,5 ליטר חלב", "חלב", 1.5, "ליטר"],
    ["1.5 ליטרים חלב", "חלב", 1.5, "ליטר"],
    ["½ ליטר שמנת", "שמנת", 0.5, "ליטר"],
    ["1½ ליטר מים", "מים", 1.5, "ליטר"],
    ["1/2 ליטר שמנת", "שמנת", 0.5, "ליטר"],
    ["250 מ\"ל שמנת", "שמנת", 250, "מ״ל"],
    ["שמנת 250 מל", "שמנת", 250, "מ״ל"],
    ["200 ml חלב", "חלב", 200, "מ״ל"],
    ["2 חבילות פסטה", "פסטה", 2, "יח׳"],
    ["פסטה 2 חבילות", "פסטה", 2, "יח׳"],
    ["בקבוק יין", "יין", 1, "יח׳"],
    ["יין בקבוק", "יין", 1, "יח׳"],
    ["3 קופסאות שימורי תירס", "שימורי תירס", 3, "יח׳"],
    ["4 יח׳ פיתות", "פיתות", 4, "יח׳"],
    ["1 ק״ג של עגבניות", "עגבניות", 1, "ק״ג"],
  ] as const)("%s", (line, name, qty, unit) => {
    expect(parseLine(line)).toEqual({ name, qty, unit });
  });

  it.each([
    ["2 כוסות קמח", "קמח", 2, "כוסות"],
    ["קמח 2 כוסות", "קמח", 2, "כוסות"],
    ["½ כוס סוכר", "סוכר", 0.5, "כוס"],
    ["חצי כוס סוכר", "סוכר", 0.5, "כוס"],
    ["סוכר חצי כוס", "סוכר", 0.5, "כוס"],
    ["1/2 כוס סוכר", "סוכר", 0.5, "כוס"],
    ["1,5 כוסות מים", "מים", 1.5, "כוסות"],
    ["כוס וחצי קמח", "קמח", 1.5, "כוס"],
    ["2 כפיות מלח", "מלח", 2, "כפיות"],
    ["מלח 2 כפיות", "מלח", 2, "כפיות"],
    ["כף שמן זית", "שמן זית", 1, "כף"],
    ["שמן זית כף", "שמן זית", 1, "כף"],
    ["3 כפות סוכר", "סוכר", 3, "כפות"],
    ["שלוש כפות סוכר", "סוכר", 3, "כפות"],
    ["כפית קינמון", "קינמון", 1, "כפית"],
    ["2 כוסות של קמח", "קמח", 2, "כוסות"],
    ["קורט מלח", "מלח", 1, "קורט"],
  ] as const)("measure: %s", (line, name, qty, measure) => {
    expect(parseLine(line)).toEqual({ name, qty, unit: "יח׳", measure });
  });

  it("keeps the measure word when it scales and when it is typed back", () => {
    expect(scaleLine("2 כוסות קמח", 6, 12)).toBe("4 כוסות קמח");
    expect(scaleLine("כף סוכר", 4, 6)).toBe("1.5 כף סוכר");
    expect(scaleLine("1 כוס אורז", 4, 5)).toBe("1.25 כוס אורז");
    expect(scaleLine("קורט מלח", 4, 1)).toBe("0.25 קורט מלח");
    expect(scalePreview(["2 כוסות קמח"], 6, 12)).toEqual([{ name: "קמח", from: "2 כוסות", to: "4 כוסות" }]);
    expect(qtyLabel(2, "יח׳", "כוסות")).toBe("2 כוסות");
  });

  it("leaves names alone when the rest is not a name", () => {
    expect(parseLine("ליטר").qty).toBeNull();
    expect(parseLine("6 ליטר").qty).toBeNull();
    expect(parseLine("1/0 ביצים").qty).toBeNull();
    expect(parseLine("לימון 1796661946748")).toEqual({ name: "לימון 1796661946748", qty: null, unit: "יח׳" });
    expect(parseLine("99999 גרם קמח").qty).toBe(99999);
    expect(parseLine("שמן זית").qty).toBeNull();
    expect(parseLine("חלב 3%").qty).toBeNull();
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
    expect(buyLabel(1, "יח׳")).toBe("");
    expect(buyLabel(1, "ק״ג")).toBe("1 ק״ג");
    expect(buyLabel(1.5, "יח׳")).toBe("×1.5");
  });
});

describe("scaling", () => {
  it("counts round up, units keep one decimal", () => {
    expect(scaleQty(6, "יח׳", 8 / 6)).toBe(8);
    expect(scaleQty(5, "יח׳", 1.5)).toBe(8);
    expect(scaleQty(3, "יח׳", 1)).toBe(3);
    expect(scaleQty(1, "ק״ג", 8 / 6)).toBe(1.3);
    expect(scaleQty(500, "גרם", 1.5)).toBe(750);
    expect(scaleQty(200, "גרם", 8 / 6)).toBe(270);
    expect(scaleQty(1, "ק״ג", 1.04)).toBe(1);
    expect(scaleQty(2, "ליטר", 0.3)).toBe(0.6);
    expect(scaleQty(300, "מ״ל", 0.5)).toBe(150);
    expect(scaleQty(5, "גרם", 0.1)).toBe(10);
    expect(scaleQty(0.1, "ק״ג", 0.1)).toBe(0.1);
  });
  it("scaleLine rounds grams to 10", () => {
    expect(scaleLine("שוקולד מריר 200 גרם", 6, 8)).toBe("270 גרם שוקולד מריר");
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
  it("scalePreviewByDish groups by dish and drops dishes without amounts", () => {
    expect(
      scalePreviewByDish(
        [
          { name: "שקשוקה", ingredients: ["6 ביצים"] },
          { name: "סלט", ingredients: ["מלפפון"] },
          { name: "עוגה", ingredients: ["ביצים 3"] },
        ],
        6,
        8,
      ),
    ).toEqual([
      { dish: "שקשוקה", changes: [{ name: "ביצים", from: "6", to: "8" }] },
      { dish: "עוגה", changes: [{ name: "ביצים", from: "3", to: "4" }] },
    ]);
    expect(scalePreviewByDish([], 6, 8)).toEqual([]);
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
