import { describe, expect, it } from "vitest";
import {
  approvedFlash,
  approvedLanding,
  budgetsSavedFlash,
  deletedFlash,
  ignoredFlash,
  invalidApproveFlash,
  staleFlash,
  ignoredManyFlash,
  MAX_UNDO_IDS,
  MAX_UNDO_CHARS,
  encodeFlash,
  flashShownOn,
  monthHref,
  parseFlash,
  savedFlash,
  shownMonth,
} from "./expense-flash";
import type { Expense } from "./expenses";

const TODAY = "2026-12-05";
const exp: Expense = {
  id: "e1",
  amount: 2500,
  category: "אוכל בחוץ",
  note: "",
  date: "2026-12-01",
  paidBy: "a@x.com",
  createdAt: "2026-12-01T10:00:00.000Z",
};

describe("shownMonth / monthHref", () => {
  it("reads the month from the return path, else the current month", () => {
    expect(shownMonth("/expenses?month=2026-11", TODAY)).toBe("2026-11");
    expect(shownMonth("/expenses?month=junk", TODAY)).toBe("2026-12");
    expect(shownMonth("/expenses?x=1", TODAY)).toBe("2026-12");
    expect(shownMonth("/expenses", TODAY)).toBe("2026-12");
    expect(shownMonth(null, TODAY)).toBe("2026-12");
    expect(shownMonth(undefined, TODAY)).toBe("2026-12");
  });
  it("links the current month without a query", () => {
    expect(monthHref("2026-12", TODAY)).toBe("/expenses");
    expect(monthHref("2026-11", TODAY)).toBe("/expenses?month=2026-11");
  });
});

describe("savedFlash", () => {
  it("says what was saved when it is in the month on screen", () => {
    expect(savedFlash(exp, null, TODAY)).toEqual({ text: "נשמר · ₪25 אוכל בחוץ" });
    expect(savedFlash({ ...exp, date: "2026-11-30", amount: 1250 }, "/expenses?month=2026-11", TODAY)).toEqual({
      text: "נשמר · ₪12.50 אוכל בחוץ",
    });
  });
  it("links to the other month when it moved", () => {
    expect(savedFlash({ ...exp, date: "2026-11-30" }, "/expenses", TODAY)).toEqual({
      text: "נשמר בנובמבר ←",
      href: "/expenses?month=2026-11",
    });
    expect(savedFlash(exp, "/expenses?month=2026-11", TODAY)).toEqual({ text: "נשמר בדצמבר ←", href: "/expenses" });
  });
});

describe("deletedFlash / approvedFlash", () => {
  it("offers undo with the deleted expense", () => {
    expect(deletedFlash(exp)).toEqual({ text: "ההוצאה נמחקה", undo: exp });
  });
  it("counts approved items and links their month", () => {
    expect(approvedFlash(0, [], TODAY)).toBeUndefined();
    expect(approvedFlash(3, ["2026-02-01", "2026-02-20", "2026-02-21"], TODAY)).toEqual({
      text: "נוספו 3 הוצאות · פברואר 2026 ←",
      href: "/expenses?month=2026-02",
    });
    expect(approvedFlash(1, ["2026-12-02"], TODAY)).toEqual({
      text: "נוספה הוצאה אחת · דצמבר 2026 ←",
      href: "/expenses",
    });
    expect(approvedFlash(2, ["2026-02-01", "2026-03-01"], TODAY)).toEqual({ text: "נוספו 2 הוצאות" });
  });
  it("says how many were left for a check (#1640)", () => {
    expect(approvedFlash(2, ["2026-02-01", "2026-02-02"], TODAY, 1)).toEqual({
      text: "נוספו 2 הוצאות · אחת נשארה לבדיקה · פברואר 2026 ←",
      href: "/expenses?month=2026-02",
    });
    expect(approvedFlash(1, ["2026-02-01", "2026-03-01"], TODAY, 3)).toEqual({ text: "נוספה הוצאה אחת · 3 נשארו לבדיקה" });
    expect(approvedFlash(0, [], TODAY, 2)).toEqual({ text: "לא נוספה הוצאה · 2 נשארו לבדיקה" });
    expect(approvedFlash(0, [], TODAY, 1)).toEqual({ text: "לא נוספה הוצאה · אחת נשארה לבדיקה" });
  });
});

/** A business name as the toast shows it: its own bidi run. */
const I = (s: string) => `⁨${s}⁩`;

describe("ignoredFlash", () => {
  it("names the business and amount, with the id for undo", () => {
    expect(ignoredFlash("t1", "מסעדה", "₪88.88")).toEqual({ text: `התעלמנו מ${I("מסעדה")} · ₪88.88`, unignore: "t1" });
  });
  it("handles an empty or long name", () => {
    expect(ignoredFlash("t1", "  ", "₪5").text).toBe(`התעלמנו מ${I("ללא שם")} · ₪5`);
    expect(ignoredFlash("t1", "x".repeat(60), "₪5").text).toBe(`התעלמנו מ־${I("x".repeat(40) + "…")} · ₪5`);
  });
  it.each([
    ["PAYPAL *SPOTIFY P2E4", `התעלמנו מ־${I("PAYPAL *SPOTIFY P2E4")} · ₪77.77`],
    ["amazon mktplace", `התעלמנו מ־${I("amazon mktplace")} · ₪77.77`],
    ["7-Eleven", `התעלמנו מ־${I("7-Eleven")} · ₪77.77`],
    ["קפה greg", `התעלמנו מ${I("קפה greg")} · ₪77.77`],
    ["מסעדה <b>x</b>", `התעלמנו מ${I("מסעדה <b>x</b>")} · ₪77.77`],
    ["*PAYPAL", `התעלמנו מ${I("*PAYPAL")} · ₪77.77`],
  ])("isolates %s from the amount", (name, text) => {
    expect(ignoredFlash("t1", name, "₪77.77").text).toBe(text);
  });
  it("round-trips through the cookie and rejects a bad id", () => {
    const f = ignoredFlash("t1", "קפה", "₪50");
    expect(parseFlash(encodeFlash(f))).toEqual(f);
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    for (const unignore of ["", "a/b", 5, "x".repeat(201)]) {
      expect(parseFlash(enc({ text: "x", unignore }))).toBeUndefined();
    }
  });
});

describe("ignoredManyFlash (#1148)", () => {
  const t = (id: string, amount: number, businessName = "קפה") => ({ id, businessName, amount });
  it("nothing ignored: no toast; one: like a single ignore", () => {
    expect(ignoredManyFlash([])).toBeUndefined();
    expect(ignoredManyFlash([t("t1", 5000)])).toEqual({ text: `התעלמנו מ${I("קפה")} · ₪50`, unignore: "t1" });
  });
  it("several: the count and the sum, with one undo for all", () => {
    const f = ignoredManyFlash([t("a", 5000), t("b", 7050)])!;
    expect(f).toEqual({ text: "התעלמנו מ־2 תנועות · ₪120.50", unignoreAll: ["a", "b"] });
    expect(parseFlash(encodeFlash(f))).toEqual(f);
  });
  it("too many for the cookie: no undo", () => {
    const many = Array.from({ length: MAX_UNDO_IDS + 1 }, (_, i) => t(`t${i}`, 100));
    expect(ignoredManyFlash(many)?.unignoreAll).toBeUndefined();
    // Long ids: the cookie would pass 4KB, so no undo even under the count.
    const long = Array.from({ length: 60 }, (_, i) => t(`${i}`.padStart(40, "x"), 100));
    const f = ignoredManyFlash(long)!;
    expect(f.unignoreAll).toBeUndefined();
    expect(f.text).toBe("התעלמנו מ־60 תנועות · ₪60");
    const ok = ignoredManyFlash(long.slice(0, 30))!;
    expect(ok.unignoreAll).toHaveLength(30);
    expect(encodeFlash(ok).length).toBeLessThan(4000);
  });
  it("rejects a bad id list", () => {
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    for (const unignoreAll of ["a", [], ["a", "b/c"], ["a", 5], Array.from({ length: Math.ceil(MAX_UNDO_CHARS / 43) + 1 }, (_, i) => `${i}`.padStart(40, "x")), Array.from({ length: MAX_UNDO_IDS + 1 }, (_, i) => `t${i}`)]) {
      expect(parseFlash(enc({ text: "x", unignoreAll }))).toBeUndefined();
    }
  });
});

describe("budgetsSavedFlash", () => {
  it("says the budget was saved", () => {
    expect(budgetsSavedFlash()).toEqual({ text: "התקציב נשמר" });
  });
});

describe("encodeFlash / parseFlash", () => {
  it("round-trips, including Hebrew and an undo", () => {
    for (const f of [{ text: "נשמר" }, { text: "x", href: "/expenses?month=2026-11" }, deletedFlash(exp)]) {
      expect(parseFlash(encodeFlash(f))).toEqual(f);
    }
  });
  it("ignores anything odd", () => {
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    expect(parseFlash(undefined)).toBeUndefined();
    expect(parseFlash("")).toBeUndefined();
    expect(parseFlash("%%%")).toBeUndefined();
    expect(parseFlash(enc(5))).toBeUndefined();
    expect(parseFlash(enc(null))).toBeUndefined();
    expect(parseFlash(enc({ text: "" }))).toBeUndefined();
    expect(parseFlash(enc({ text: "x".repeat(201) }))).toBeUndefined();
    expect(parseFlash(enc({ text: "x", href: "https://evil.example" }))).toBeUndefined();
    expect(parseFlash(enc({ text: "x", undo: { id: "" } }))).toBeUndefined();
  });
});

describe("approvedLanding", () => {
  const flash = { text: "נוספו 3 הוצאות" };
  it.each([
    [flash, 0, "/expenses"],
    [flash, 7, "/expenses/inbox"],
    [undefined, 0, "/expenses/inbox"],
    [undefined, 5, "/expenses/inbox"],
  ])("flash %j, %i left -> %s", (f, left, to) => {
    expect(approvedLanding(f, left)).toBe(to);
  });
});

describe("flashShownOn", () => {
  it.each([
    [undefined, true],
    [null, true],
    ["/expenses", true],
    ["/expenses?month=2026-11", true],
    ["/expenses/bills", true],
    ["/expenses/bills/", true],
    ["/expenses/bills?from=%2F", true],
    ["/expenses/inbox", true],
    ["/", false],
    ["/inventory", false],
    ["/expenses/trends", false],
    ["/expenses/abc", false],
  ])("%s -> %s", (from, shown) => {
    expect(flashShownOn(from)).toBe(shown);
  });
});

describe("staleFlash", () => {
  const pick = { category: "מכולת", paidBy: "a@b.c" };
  const tx = (status: string, businessName = "קפה") => ({ id: "t1", businessName, status });
  it("gone", () => {
    expect(staleFlash("approve", undefined, undefined, pick)).toEqual({ text: "התנועה כבר לא בתיבה" });
  });
  it("approve on an ignored row offers to add it anyway", () => {
    expect(staleFlash("approve", tx("ignored"), undefined, pick)).toEqual({
      text: `${I("קפה")} כבר סומן ׳התעלם׳ בטלפון השני`,
      addAnyway: { id: "t1", ...pick },
    });
  });
  it("ignore on an ignored row only says so", () => {
    expect(staleFlash("ignore", tx("ignored"), undefined, pick)).toEqual({ text: `${I("קפה")} כבר סומן ׳התעלם׳` });
  });
  it("an approved row names the category and links to the expense", () => {
    expect(staleFlash("approve", tx("approved", "שופרסל דיל"), { id: "e 1", category: "בית" }, pick)).toEqual({
      text: `${I("שופרסל דיל")} כבר נוסף (בית)`,
      href: "/expenses/e%201",
    });
    expect(staleFlash("ignore", tx("approved"), undefined, pick)).toEqual({ text: `${I("קפה")} כבר נוסף` });
  });
  it("a row that is pending again, and a long or empty name", () => {
    expect(staleFlash("approve", tx("pending"), undefined, pick)).toEqual({ text: `${I("קפה")} השתנה בינתיים` });
    expect(staleFlash("approve", tx("approved", " "), undefined, pick).text).toBe(`${I("ללא שם")} כבר נוסף`);
    expect(staleFlash("approve", tx("approved", "x".repeat(60)), undefined, pick).text).toBe(`${I("x".repeat(40) + "…")} כבר נוסף`);
    expect(staleFlash("approve", tx("approved", "PAYPAL *SPOTIFY"), undefined, pick).text).toBe(`${I("PAYPAL *SPOTIFY")} כבר נוסף`);
  });
  it("invalid approve", () => {
    expect(invalidApproveFlash("קפה").text).toBe(`${I("קפה")} לא נוספה: הסכום או הקטגוריה לא תקינים`);
  });
  it("round-trips through the cookie and rejects a bad addAnyway", () => {
    const f = staleFlash("approve", tx("ignored"), undefined, pick);
    expect(parseFlash(encodeFlash(f))).toEqual(f);
    const enc = (v: unknown) => Buffer.from(JSON.stringify(v)).toString("base64url");
    const bad: unknown[] = [
      5,
      null,
      { id: "a/b", category: "x", paidBy: "y" },
      { id: "a", category: 1, paidBy: "y" },
      { id: "a", category: "x".repeat(51), paidBy: "y" },
      { id: "a", category: "x", paidBy: 2 },
      { id: "a", category: "x", paidBy: "y".repeat(201) },
    ];
    for (const addAnyway of bad) expect(parseFlash(enc({ text: "x", addAnyway }))).toBeUndefined();
  });
});
