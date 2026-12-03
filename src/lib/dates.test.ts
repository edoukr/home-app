import { describe, expect, it } from "vitest";
import { dateText, formatDate, shiftDay } from "./dates";

describe("shiftDay", () => {
  it("moves across month and year edges", () => {
    expect(shiftDay("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDay("2026-01-01", -1)).toBe("2025-12-31");
    expect(shiftDay("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("formatDate", () => {
  it("is DD/MM/YYYY", () => {
    expect(formatDate("2026-12-03")).toBe("03/12/2026");
    expect(formatDate("2026-01-09")).toBe("09/01/2026");
  });
});

describe("dateText", () => {
  it("says היום, אתמול or the date", () => {
    expect(dateText("2026-12-03", "2026-12-03")).toBe("היום");
    expect(dateText("2026-12-02", "2026-12-03")).toBe("אתמול");
    expect(dateText("2026-11-30", "2026-12-03")).toBe("30/11/2026");
  });
});
