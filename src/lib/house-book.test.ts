import { beforeEach, describe, expect, it } from "vitest";
import { getChore, type Chore } from "./chores";
import { getDb, resetDb } from "./db";
import {
  addAppliance,
  addMonths,
  deleteAppliance,
  getAppliance,
  listAppliances,
  maintText,
  normalizePhone,
  parseDateInput,
  parseMonths,
  rowOf,
  telHref,
  updateAppliance,
  validateAppliance,
  warranty,
  type Appliance,
} from "./house-book";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("parseDateInput", () => {
  it.each([
    ["03/12/2026", "2026-12-03"],
    ["3/12/2026", "2026-12-03"],
    ["3.12.2026", "2026-12-03"],
    ["3.12.26", "2026-12-03"],
    ["3-12-2026", "2026-12-03"],
    ["  03/12/2026 ", "2026-12-03"],
    ["2026-12-03", "2026-12-03"],
    ["2026-2-3", "2026-02-03"],
    ["29/02/2028", "2028-02-29"],
  ])("%s -> %s", (raw, iso) => expect(parseDateInput(raw)).toBe(iso));

  it.each(["31/02/2026", "29/02/2027", "12/2026", "abc", "", "2026-13-01", "03/12/26x", "03/12", "1/1/202"])(
    "%s is not a date",
    (raw) => expect(parseDateInput(raw)).toBeNull(),
  );
});

describe("addMonths", () => {
  it.each([
    ["2026-12-03", 12, "2027-12-03"],
    ["2026-12-03", 1, "2027-01-03"],
    ["2026-01-31", 1, "2026-02-28"],
    ["2028-01-31", 1, "2028-02-29"],
    ["2026-11-30", 3, "2027-02-28"],
    ["2026-12-31", 24, "2028-12-31"],
    ["2026-06-15", 0, "2026-06-15"],
  ])("%s + %i months = %s", (date, months, expected) => expect(addMonths(date, months)).toBe(expected));
});

describe("parseMonths", () => {
  it.each([
    ["שנה", 12],
    ["שנתיים", 24],
    ["חודש", 1],
    ["חודשיים", 2],
    ["חצי שנה", 6],
    ["שנה וחצי", 18],
    ["שנה ו-חצי", 18],
    ["שנתיים וחצי", 30],
    ["3 שנים וחצי", 42],
    ["3 שנים", 36],
    ["3שנים", 36],
    ["5 שנות אחריות".replace(" אחריות", ""), 60],
    ["1.5 שנים", 18],
    ["1,5 שנים", 18],
    ["1½ שנים", 18],
    ["½ שנה", 6],
    ["1/2 שנה", 6],
    ["0.5 שנה", 6],
    ["1.25 שנה", 15],
    ["2 שנה", 24],
    ["6 חודשים", 6],
    ["6חודשים", 6],
    ["24 months", 24],
    ["18 mo", 18],
    ["3 m", 3],
    ["2 years", 24],
    ["2 Years", 24],
    ["1 year", 12],
    ["Year", 12],
    ["month", 1],
    ["2y", 24],
    ["2 yrs", 24],
    ["  2   שנים ", 24],
  ])("%s -> %i months", (raw, months) => expect(parseMonths(raw)).toBe(months));

  it.each(["2", "", "abc", "0 שנים", "0/2 שנה", "1/0 שנה", "1.3 חודשים", "1.5 חודשים", "שלוש שנים", "חצי"])(
    "%s is not a duration",
    (raw) => expect(parseMonths(raw)).toBeNull(),
  );
});

describe("normalizePhone", () => {
  it.each([
    ["050-1234567", "050-1234567"],
    ["0501234567", "050-1234567"],
    ["050 123 4567", "050-1234567"],
    ["050-123-4567", "050-1234567"],
    ["(050) 123-4567", "050-1234567"],
    ["050.123.4567", "050-1234567"],
    ["+972 50 123 4567", "050-1234567"],
    ["+972-50-1234567", "050-1234567"],
    ["972501234567", "050-1234567"],
    ["00972501234567", "050-1234567"],
    ["03-1234567", "03-1234567"],
    ["031234567", "03-1234567"],
    ["+972-3-123-4567", "03-1234567"],
    ["077-1234567", "077-1234567"],
    ["04 8123456", "04-8123456"],
    ["1-800-123456", "1800-123456"],
    ["1700123456", "1700-123456"],
    ["*2345", null],
    ["12345", null],
    ["abc", null],
    ["060-1234567", null],
    ["050-12345", null],
  ])("%s -> %s", (raw, phone) => expect(normalizePhone(raw)).toBe(phone));

  it("builds a tel link", () => expect(telHref("050-1234567")).toBe("tel:0501234567"));
});

describe("warranty and upkeep text", () => {
  const today = "2026-12-02";
  it.each([
    ["", "אין תאריך אחריות", "none"],
    ["2027-12-02", "באחריות עד 02/12/2027", "ok"],
    ["2027-01-31", "באחריות עד 31/01/2027 (עוד 60 ימים)", "soon"],
    ["2027-01-30", "באחריות עד 30/01/2027 (עוד 59 ימים)", "soon"],
    ["2026-12-03", "באחריות עד 03/12/2026 (מחר)", "soon"],
    ["2026-12-02", "באחריות עד 02/12/2026 (היום)", "soon"],
    ["2026-12-01", "האחריות נגמרה ב-01/12/2026", "ended"],
  ])("%s", (until, text, tone) => expect(warranty(until, today)).toEqual({ text, tone }));

  it.each([
    [1, "כל חודש"],
    [2, "כל חודשיים"],
    [3, "כל 3 חודשים"],
    [12, "כל שנה"],
  ])("%i months", (months, text) => expect(maintText(months)).toBe(text));
});

describe("validateAppliance", () => {
  it("accepts a full form", () => {
    expect(
      validateAppliance({
        name: " מדיח כלים ",
        place: "מטבח",
        boughtOn: "3/12/2025",
        warrantyUntil: "שנתיים",
        techName: "אבי",
        techPhone: "+972 50 123 4567",
        notes: "בוש",
        maintTask: "ניקוי פילטר",
        maintEvery: "חצי שנה",
      }),
    ).toEqual({
      ok: true,
      value: {
        name: "מדיח כלים",
        place: "מטבח",
        boughtOn: "2025-12-03",
        warrantyUntil: "2027-12-03",
        techName: "אבי",
        techPhone: "050-1234567",
        notes: "בוש",
        maintMonths: 6,
        maintTask: "ניקוי פילטר",
      },
    });
  });

  it("needs only a name", () => {
    expect(validateAppliance({ name: "תנור" })).toEqual({
      ok: true,
      value: { name: "תנור", place: "", boughtOn: "", warrantyUntil: "", techName: "", techPhone: "", notes: "", maintMonths: null, maintTask: "" },
    });
    expect(validateAppliance({})).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
  });

  it("takes a warranty date as is", () => {
    expect(validateAppliance({ name: "x", warrantyUntil: "01/05/2028" })).toMatchObject({ value: { warrantyUntil: "2028-05-01" } });
  });

  it.each([
    ["maintEvery digits", { maintEvery: "3" }, 3],
    ["maintEvery year word", { maintEvery: "שנה" }, 12],
    ["maintEvery months word", { maintEvery: "3 חודשים" }, 3],
    ["maintEvery English", { maintEvery: "6 Months" }, 6],
  ])("%s", (_n, input, months) => {
    expect(validateAppliance({ name: "x", ...input })).toMatchObject({ value: { maintMonths: months } });
  });

  it.each([
    ["name too long", { name: "א".repeat(61) }, "name"],
    ["place too long", { name: "x", place: "א".repeat(41) }, "place"],
    ["tech too long", { name: "x", techName: "א".repeat(41) }, "techName"],
    ["notes too long", { name: "x", notes: "א".repeat(501) }, "notes"],
    ["task too long", { name: "x", maintTask: "א".repeat(31) }, "maintTask"],
    ["bad bought date", { name: "x", boughtOn: "31/02/2026" }, "boughtOn"],
    ["bad warranty", { name: "x", warrantyUntil: "הרבה" }, "warrantyUntil"],
    ["warranty too long", { name: "x", boughtOn: "01/01/2026", warrantyUntil: "21 שנים" }, "warrantyUntil"],
    ["warranty length without bought date", { name: "x", warrantyUntil: "שנתיים" }, "warrantyUntil"],
    ["bad phone", { name: "x", techPhone: "12" }, "techPhone"],
    ["upkeep 0", { name: "x", maintEvery: "0" }, "maintEvery"],
    ["upkeep 13", { name: "x", maintEvery: "13" }, "maintEvery"],
    ["upkeep 2 years", { name: "x", maintEvery: "2 שנים" }, "maintEvery"],
    ["upkeep words", { name: "x", maintEvery: "לפעמים" }, "maintEvery"],
  ])("%s", (_n, input, field) => {
    const result = validateAppliance(input);
    expect(result.ok).toBe(false);
    expect(result.ok === false && Object.keys(result.errors)).toEqual([field]);
  });
});

describe("storage", () => {
  const NOW = Date.UTC(2026, 11, 2, 10);
  const db = () => getDb();

  it("adds, lists by name and reads back", async () => {
    await addAppliance(db(), { name: "תנור" }, NOW);
    const r = await addAppliance(db(), { name: "מדיח", techName: "אבי", techPhone: "0501234567" }, NOW);
    expect(r.ok && r.appliance.choreId).toBe("");
    expect((await listAppliances(db())).map((a) => a.name)).toEqual(["מדיח", "תנור"]);
    const id = r.ok ? r.appliance.id : "";
    expect(await getAppliance(db(), id)).toMatchObject({ name: "מדיח", techPhone: "050-1234567", createdAt: NOW });
  });

  it("returns validation errors", async () => {
    expect(await addAppliance(db(), { name: "" })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(await updateAppliance(db(), "x", { name: "" })).toMatchObject({ ok: false });
  });

  it("makes a chore from the upkeep, keeps it in step, and removes it", async () => {
    const added = await addAppliance(db(), { name: "מזגן סלון", maintTask: "החלפת פילטר", maintEvery: "3" }, NOW, "me");
    if (!added.ok) throw new Error("add failed");
    const choreId = added.appliance.choreId;
    expect(await getChore(db(), choreId)).toMatchObject({ name: "החלפת פילטר - מזגן סלון", intervalDays: 90, lastDoneAt: null });

    const renamed = await updateAppliance(db(), added.appliance.id, { name: "מזגן חדר שינה", maintEvery: "6" }, "me");
    expect(renamed.ok && renamed.appliance).toMatchObject({ choreId, createdAt: NOW, maintMonths: 6 });
    expect(await getChore(db(), choreId)).toMatchObject({ name: "תחזוקה - מזגן חדר שינה", intervalDays: 180 });

    const none = await updateAppliance(db(), added.appliance.id, { name: "מזגן חדר שינה" });
    expect(none.ok && none.appliance.choreId).toBe("");
    expect(await getChore(db(), choreId)).toBeUndefined();

    const again = await updateAppliance(db(), added.appliance.id, { name: "מזגן", maintEvery: "12" });
    expect(again.ok && again.appliance.choreId).not.toBe("");
  });

  it("makes a new chore when the old one was deleted", async () => {
    const added = await addAppliance(db(), { name: "מסנן מים", maintEvery: "6" }, NOW);
    if (!added.ok) throw new Error("add failed");
    await db().repo("chores").delete(added.appliance.choreId);
    const saved = await updateAppliance(db(), added.appliance.id, { name: "מסנן מים", maintEvery: "6" });
    expect(saved.ok && saved.appliance.choreId).not.toBe(added.appliance.choreId);
  });

  it("keeps the effort and minutes the chore got", async () => {
    const added = await addAppliance(db(), { name: "בוילר", maintEvery: "12" }, NOW);
    if (!added.ok) throw new Error("add failed");
    await db().repo("chores").update(added.appliance.choreId, { effort: "heavy", minutes: 20 });
    await updateAppliance(db(), added.appliance.id, { name: "בוילר", maintEvery: "12" });
    expect(await getChore(db(), added.appliance.choreId)).toMatchObject({ effort: "heavy", minutes: 20 });
  });

  it("refuses a chore name that is too long, on add and on update", async () => {
    const long = { name: "א".repeat(60), maintTask: "ב".repeat(30), maintEvery: "3" };
    expect(await addAppliance(db(), long, NOW)).toMatchObject({ ok: false, errors: { maintTask: expect.any(String) } });
    const added = await addAppliance(db(), { name: "קצר", maintEvery: "3" }, NOW);
    if (!added.ok) throw new Error("add failed");
    expect(await updateAppliance(db(), added.appliance.id, long)).toMatchObject({ ok: false, errors: { maintTask: expect.any(String) } });
    expect((await db().repo<Chore>("chores").list()).filter((c) => c.name.includes("קצר"))).toHaveLength(1);
  });

  it("reports a missing appliance", async () => {
    expect(await updateAppliance(db(), "nope", { name: "x" })).toEqual({ ok: false, notFound: true });
  });

  it("deletes the appliance and its chore", async () => {
    const added = await addAppliance(db(), { name: "מזגן", maintEvery: "3" }, NOW);
    const plain = await addAppliance(db(), { name: "תנור" }, NOW);
    if (!added.ok || !plain.ok) throw new Error("add failed");
    await deleteAppliance(db(), added.appliance.id, "me");
    await deleteAppliance(db(), plain.appliance.id);
    await deleteAppliance(db(), "gone");
    expect(await listAppliances(db())).toEqual([]);
    expect(await getChore(db(), added.appliance.choreId)).toBeUndefined();
  });
});

describe("rowOf", () => {
  const base: Appliance = {
    id: "a1",
    name: "מדיח",
    place: "מטבח",
    boughtOn: "2025-12-03",
    warrantyUntil: "2027-12-03",
    techName: "אבי",
    techPhone: "050-1234567",
    notes: "",
    maintMonths: 3,
    maintTask: "",
    choreId: "c1",
    createdAt: 1,
  };

  it("shows the warranty, the technician and the upkeep", () => {
    expect(rowOf(base, "2026-12-02")).toEqual({
      id: "a1",
      name: "מדיח",
      place: "מטבח",
      warranty: "באחריות עד 03/12/2027",
      tone: "ok",
      techName: "אבי",
      techPhone: "050-1234567",
      upkeep: "תחזוקה כל 3 חודשים",
    });
  });

  it("has no upkeep line without upkeep", () => {
    expect(rowOf({ ...base, maintMonths: null, maintTask: "x" }, "2026-12-02").upkeep).toBe("");
    expect(rowOf({ ...base, maintTask: "פילטר" }, "2026-12-02").upkeep).toBe("פילטר כל 3 חודשים");
  });
});
