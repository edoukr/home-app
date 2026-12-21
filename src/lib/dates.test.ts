import { describe, expect, it } from "vitest";
import { dateText, dayWhen, daysBetween, formatDate, shiftDay, shortWeekday, weekdayHint, weekdayName } from "./dates";

describe("weekdayName and daysBetween", () => {
  it("names the weekday without 'יום'", () => {
    expect(weekdayName("2026-12-11")).toBe("שישי");
    expect(weekdayName("2026-12-12")).toBe("שבת");
  });
  it("counts days both ways", () => {
    expect(daysBetween("2026-12-04", "2026-12-11")).toBe(7);
    expect(daysBetween("2026-12-04", "2026-12-01")).toBe(-3);
  });
});

describe("dayWhen", () => {
  const today = "2026-12-04";
  it("says today, tomorrow and yesterday", () => {
    expect(dayWhen("2026-12-04", today)).toBe("היום");
    expect(dayWhen("2026-12-05", today)).toBe("מחר");
    expect(dayWhen("2026-12-03", today)).toBe("אתמול");
  });
  it("uses one short style for every other day", () => {
    expect(dayWhen("2026-12-06", today)).toBe("יום א׳ 06/12");
    expect(dayWhen("2026-12-11", today)).toBe("יום ו׳ 11/12");
    expect(dayWhen("2026-12-12", today)).toBe("יום ש׳ 12/12");
    expect(dayWhen("2026-12-19", today)).toBe("יום ש׳ 19/12");
    expect(dayWhen("2026-11-28", today)).toBe("יום ש׳ 28/11");
  });
  it("shows the year when it is not this year", () => {
    expect(dayWhen("2027-09-11", "2026-12-21")).toBe("יום ש׳ 11/09/2027");
    expect(dayWhen("2027-01-02", "2026-12-21")).toBe("יום ש׳ 02/01/2027");
    expect(dayWhen("2025-12-31", "2026-12-21")).toBe("יום ד׳ 31/12/2025");
    expect(dayWhen("2027-01-01", "2026-12-31")).toBe("מחר");
    expect(dayWhen("2026-12-25", "2026-12-21")).toBe("יום ו׳ 25/12");
  });
  it("short weekday covers all seven days", () => {
    expect(["06", "07", "08", "09", "10", "11", "12"].map((d) => shortWeekday(`2026-12-${d}`))).toEqual([
      "יום א׳", "יום ב׳", "יום ג׳", "יום ד׳", "יום ה׳", "יום ו׳", "יום ש׳",
    ]);
  });
});

describe("weekdayHint", () => {
  it("gives the weekday of typed dates", () => {
    expect(weekdayHint("11/12/2026")).toBe("יום שישי");
    expect(weekdayHint(" 12.12.26 ")).toBe("יום שבת");
  });
  it("is empty for text that is not a real date", () => {
    expect(weekdayHint("")).toBe("");
    expect(weekdayHint("11/12")).toBe("");
    expect(weekdayHint("31/02/2026")).toBe("");
  });
});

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
