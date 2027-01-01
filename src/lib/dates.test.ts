import { describe, expect, it } from "vitest";
import { dateText, dayWhen, dayWhenInWeek, daysBetween, pastDayInWeek, formatDate, parseTypedDate, shortDate, shiftDay, shortWeekday, typedDateParts, weekdayHint, weekdayName } from "./dates";

describe("parseTypedDate", () => {
  it.each([
    ["11/12/2026", "2026-12-11"],
    ["1/2/2027", "2027-02-01"],
    ["11.12.26", "2026-12-11"],
    ["11-12-2026", "2026-12-11"],
    ["1,1,2027", "2027-01-01"],
    ["1 1 2027", "2027-01-01"],
    [" 01 01 27 ", "2027-01-01"],
    ["01012027", "2027-01-01"],
    ["010127", "2027-01-01"],
    ["11122026", "2026-12-11"],
    ["29022028", "2028-02-29"],
  ])("%s -> %s", (raw, iso) => expect(parseTypedDate(raw)).toBe(iso));

  it.each(["", "abc", "31/02/2026", "29022027", "32012027", "01132027", "00012027", "2026-12-11", "0101", "01012", "1/1", "1/1/202"])(
    "%j is not a date",
    (raw) => expect(parseTypedDate(raw)).toBe(""),
  );

  it("reads DDMM as the next such day when today is given", () => {
    expect(parseTypedDate("2412", "2026-12-26")).toBe("2027-12-24");
    expect(parseTypedDate("2612", "2026-12-26")).toBe("2026-12-26");
    expect(parseTypedDate("0101", "2026-12-26")).toBe("2027-01-01");
    expect(parseTypedDate("3112", "2026-12-26")).toBe("2026-12-31");
    expect(parseTypedDate("3102", "2026-12-26")).toBe("");
  });
});

describe("typedDateParts", () => {
  it("gives the parts without checking the date exists", () => {
    expect(typedDateParts("31/02/2026")).toEqual([31, 2, 2026]);
    expect(typedDateParts("3102", "2026-12-26")).toEqual([31, 2, 2026]);
    expect(typedDateParts("hello")).toBeNull();
  });
  it("weekdayHint works for digits alone", () => {
    expect(weekdayHint("11122026", "2026-12-04")).toBe("יום ו׳ 11/12");
  });
});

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

describe("dayWhenInWeek", () => {
  // Monday 28/12/2026: the week runs Sunday 27/12 to Saturday 02/01/2027.
  const today = "2026-12-28";
  it.each([
    ["2026-12-28", "היום"],
    ["2026-12-29", "מחר"],
    ["2026-12-27", "אתמול"],
    ["2026-12-31", "יום ה׳"],
    ["2027-01-02", "יום ש׳"],
    ["2027-01-03", "יום א׳ 03/01/2027"],
    ["2027-01-06", "יום ד׳ 06/01/2027"],
    ["2026-12-26", "יום ש׳ 26/12"],
  ])("%s -> %s", (date, text) => {
    expect(dayWhenInWeek(date, today)).toBe(text);
  });
});

describe("pastDayInWeek", () => {
  // 01/01/2027 is a Friday: the week began Sunday 27/12.
  it.each([
    ["2026-12-31", "2027-01-01", "אתמול"],
    ["2026-12-30", "2027-01-01", "יום ד׳"],
    ["2026-12-27", "2027-01-01", "יום א׳"],
    ["2026-12-26", "2027-01-01", "יום ש׳ 26/12/2026"],
    ["2026-11-30", "2027-01-01", "יום ב׳ 30/11/2026"],
    ["2026-12-27", "2026-12-27", "היום"],
    ["2026-12-25", "2026-12-27", "יום ו׳ 25/12"],
    ["2026-12-26", "2026-12-27", "אתמול"],
    ["2026-12-28", "2026-12-27", "מחר"],
    ["2025-12-31", "2027-01-01", "יום ד׳ 31/12/2025"],
    ["2027-01-01", "2027-01-02", "אתמול"],
    ["2026-12-31", "2027-01-02", "יום ה׳"],
  ])("%s on %s -> %s", (date, today, text) => {
    expect(pastDayInWeek(date, today)).toBe(text);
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
  // Thursday 31/12/2026: the week runs to Saturday 02/01/2027.
  it.each([
    ["31/12/2026", "היום"],
    ["01/01/2027", "מחר"],
    ["30.12.26", "אתמול"],
    ["02/01/2027", "יום ש׳"],
    [" 2.1.27 ", "יום ש׳"],
    ["03/01/2027", "יום א׳ 03/01/2027"],
    ["03012027", "יום א׳ 03/01/2027"],
    ["06-01-2027", "יום ד׳ 06/01/2027"],
  ])("says %s as %s, like the lists", (typed, text) => {
    expect(weekdayHint(typed, "2026-12-31")).toBe(text);
  });
  it("is empty for text that is not a real date", () => {
    expect(weekdayHint("", "2026-12-04")).toBe("");
    expect(weekdayHint("11/12", "2026-12-04")).toBe("");
    expect(weekdayHint("31/02/2026", "2026-12-04")).toBe("");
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

describe("shortDate", () => {
  it.each([
    ["2027-11-30", "2027-01-01", "30/11"],
    ["2026-11-30", "2027-01-01", "30/11/2026"],
    ["2028-02-05", "2027-12-31", "05/02/2028"],
    ["2027-01-01", "2027-01-01", "01/01"],
  ])("%s on %s is %s", (date, today, want) => {
    expect(shortDate(date, today)).toBe(want);
  });
});

describe("dateText", () => {
  it("says היום, אתמול or the date", () => {
    expect(dateText("2026-12-03", "2026-12-03")).toBe("היום");
    expect(dateText("2026-12-02", "2026-12-03")).toBe("אתמול");
    expect(dateText("2026-11-30", "2026-12-03")).toBe("30/11/2026");
  });
});
