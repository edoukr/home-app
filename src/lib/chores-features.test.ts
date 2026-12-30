import { beforeEach, describe, expect, it } from "vitest";
import {
  addChore,
  buildChores,
  choreSub,
  DAY_MS,
  daysOf,
  daysText,
  expectedFor,
  getChore,
  isFixed,
  loadChores,
  pauseShift,
  pickToday,
  skipToday,
  unskip,
  updateChore,
  validateChore,
  type Chore,
} from "./chores";
import { endPause, isPaused, loadPause, pauseEndLabel, pauseText, savePause, validatePause, PAUSE_ERRORS } from "./chore-pause";
import { choreChanges } from "./audit-inventory";
import { getDb, resetDb } from "@/lib/db";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-02 12:00 in Jerusalem.
const NOW = Date.parse("2026-12-02T10:00:00Z");
const at = (iso: string) => Date.parse(`${iso}T10:00:00Z`);

const chore = (id: string, o: Partial<Chore> = {}): Chore => ({
  id,
  name: id,
  intervalDays: 7,
  lastDoneAt: NOW - 30 * DAY_MS,
  effort: "small",
  minutes: null,
  weekday: null,
  createdAt: 0,
  ...o,
});

const base = { name: "זבל", intervalDays: "7", effort: "small", minutes: "" };

describe("several fixed weekdays", () => {
  it("reads days from the list, or from the old single weekday", () => {
    expect(daysOf({ weekday: 2, weekdays: [0, 3] })).toEqual([0, 3]);
    expect(daysOf({ weekday: 2 })).toEqual([2]);
    expect(daysOf({ weekday: 2, weekdays: [] })).toEqual([2]);
    expect(daysOf({ weekday: null })).toEqual([]);
    expect(isFixed({ weekdays: [1] })).toBe(true);
    expect(isFixed({ weekday: null, weekdays: [] })).toBe(false);
  });

  it("writes the days in words", () => {
    expect(daysText([0])).toBe("ראשון");
    expect(daysText([0, 3])).toBe("ראשון ורביעי");
    expect(daysText([0, 2, 3])).toBe("ראשון, שלישי ורביעי");
    expect(choreSub({ intervalDays: 7, weekdays: [0, 3] })).toBe("כל יום ראשון ורביעי");
  });

  it("validates a list of days: sorted, no repeats, never Shabbat", () => {
    expect(validateChore({ ...base, weekday: "3,0,3" })).toMatchObject({ ok: true, value: { weekday: 0, weekdays: [0, 3] } });
    expect(validateChore({ ...base, weekday: "2" })).toMatchObject({ ok: true, value: { weekday: 2, weekdays: [2] } });
    for (const bad of ["", "6", "0,6", "x", "0,,3"]) {
      expect(validateChore({ ...base, weekday: bad })).toMatchObject({ ok: false, errors: { weekday: "בוחרים יום אחד לפחות" } });
    }
  });

  it("is a card on each picked day", () => {
    const garbage = chore("garbage", { weekday: 0, weekdays: [0, 3] });
    const wed = pickToday([garbage], [], NOW);
    expect(wed.cards.map((c) => c.chore.id)).toEqual(["garbage"]);
    const tue = pickToday([garbage], [], at("2026-12-01"));
    // Sunday was missed, so it stays on Tuesday, saying which day it was.
    expect(tue.cards.map((c) => c.missed)).toEqual([0]);
    // Skipped on Tuesday, it is gone until its next day.
    expect(pickToday([{ ...garbage, skippedOn: "2026-12-01" }], [], at("2026-12-01")).cards).toEqual([]);
  });

  it("is expected on each picked day ahead", () => {
    const garbage = chore("garbage", { weekday: 0, weekdays: [0, 3] });
    expect(expectedFor([garbage], "2026-12-06", NOW).map((c) => c.id)).toEqual(["garbage"]);
    expect(expectedFor([garbage], "2026-12-07", NOW)).toEqual([]);
    expect(expectedFor([garbage], "2026-12-09", NOW).map((c) => c.id)).toEqual(["garbage"]);
  });

  it("is saved and edited with all its days", async () => {
    const db = getDb();
    const added = await addChore(db, { ...base, weekday: "0,3" }, NOW);
    if (!added.ok) throw new Error("not saved");
    expect(added.chore).toMatchObject({ weekday: 0, weekdays: [0, 3] });
    const edited = await updateChore(db, added.chore.id, { ...base, weekday: "1" });
    expect(edited.ok).toBe(true);
    expect(await getChore(db, added.chore.id)).toMatchObject({ weekday: 1, weekdays: [1] });
    await updateChore(db, added.chore.id, base);
    expect(await getChore(db, added.chore.id)).toMatchObject({ weekday: null, weekdays: [] });
  });

  it("shows day changes in the history", () => {
    const a = chore("a", { weekday: 0, weekdays: [0] });
    const b = chore("a", { weekday: 0, weekdays: [0, 3] });
    expect(choreChanges(a, b)).toEqual([{ field: "weekday", from: "ראשון", to: "ראשון ורביעי" }]);
    expect(choreChanges(chore("a"), b)).toEqual([{ field: "weekday", from: "—", to: "ראשון ורביעי" }]);
  });
});

describe("לא היום", () => {
  it("hides a chore for today only", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const first = (await loadChores(db, NOW)).today.cards[0].chore;
    expect(await skipToday(db, first.id, NOW)).toBe(true);
    const today = await loadChores(db, NOW);
    expect(today.today.cards.map((c) => c.chore.id)).not.toContain(first.id);
    expect(today.today.cards).toHaveLength(3);
    const tomorrow = await loadChores(db, NOW + DAY_MS);
    expect(tomorrow.chores.find((c) => c.id === first.id)?.skippedOn).toBe("2026-12-02");
    expect(tomorrow.today.cards.map((c) => c.chore.id)).toContain(first.id);
  });

  it("can be taken back, and a missing chore is reported", async () => {
    const db = getDb();
    const added = await addChore(db, base, NOW);
    if (!added.ok) throw new Error("not saved");
    await skipToday(db, added.chore.id, NOW);
    expect((await getChore(db, added.chore.id))?.skippedOn).toBe("2026-12-02");
    await unskip(db, added.chore.id);
    expect((await getChore(db, added.chore.id))?.skippedOn).toBe("");
    await unskip(db, added.chore.id);
    expect(await skipToday(db, "nope", NOW)).toBe(false);
  });

  it("also hides a fixed-day chore", () => {
    const fixed = chore("f", { weekday: 3, weekdays: [3], skippedOn: "2026-12-02" });
    expect(pickToday([fixed], [], NOW).cards).toEqual([]);
  });
});

describe("pause", () => {
  const pause = { from: "2026-12-10", to: "2026-12-16" };

  it("gives no cards, only meal tasks, while paused", () => {
    const meal = [{ id: "m", name: "קניות", mealName: "ארוחה", done: false }];
    const t = pickToday([chore("a")], [], NOW, meal, true);
    expect(t).toMatchObject({ paused: true, shabbat: false, empty: false, allClear: false });
    expect(t.cards.map((c) => c.chore.name)).toEqual(["קניות"]);
    expect(buildChores([chore("a")], [], NOW, [], true).today.paused).toBe(true);
  });

  it("shifts a chore by the days of the pause", () => {
    const before = at("2026-12-01");
    expect(Math.round(pauseShift(before, pause) / DAY_MS)).toBe(7);
    const during = at("2026-12-13");
    expect(pauseShift(during, pause) / DAY_MS).toBeCloseTo(3.5, 1);
    expect(pauseShift(at("2026-12-20"), pause)).toBe(0);
  });

  it("does not expect chores during the pause and counts the stopped clocks", () => {
    const a = chore("a", { intervalDays: 7, lastDoneAt: at("2026-12-05") });
    // Due 12/12 (Shabbat), so it shows on Sunday 12/13; the pause moves it a week.
    expect(expectedFor([a], "2026-12-13", NOW).map((c) => c.id)).toEqual(["a"]);
    expect(expectedFor([a], "2026-12-13", NOW, [], pause)).toEqual([]);
    expect(expectedFor([a], "2026-12-20", NOW, [], pause).map((c) => c.id)).toEqual(["a"]);
    expect(expectedFor([chore("n", { lastDoneAt: null })], "2026-12-03", NOW, [], pause)).toHaveLength(1);
  });

  it("checks the dates", () => {
    const today = "2026-12-02";
    expect(validatePause({ from: "10/12/2026", to: "16/12/2026" }, today)).toEqual({ ok: true, pause });
    expect(validatePause({ from: "01/11/2026", to: "16/12/2026" }, today)).toMatchObject({ ok: true, pause: { from: today } });
    expect(validatePause({ from: "x", to: "" }, today)).toEqual({ ok: false, errors: { from: PAUSE_ERRORS.from, to: PAUSE_ERRORS.to } });
    expect(validatePause({}, today)).toMatchObject({ ok: false });
    // No fixed example date: it goes stale and then fails its own validation.
    expect(PAUSE_ERRORS.from).not.toMatch(/\d/);
    expect(PAUSE_ERRORS.to).not.toMatch(/\d/);
    expect(validatePause({ from: "10/12/2026", to: "01/12/2026" }, today)).toEqual({ ok: false, errors: { to: PAUSE_ERRORS.past } });
    expect(validatePause({ from: "10/12/2026", to: "09/12/2026" }, today)).toEqual({ ok: false, errors: { to: PAUSE_ERRORS.order } });
    expect(validatePause({ from: "10/12/2026", to: "10/12/2028" }, today)).toEqual({ ok: false, errors: { to: PAUSE_ERRORS.long } });
  });

  it("says when it is on", () => {
    expect(isPaused(undefined, "2026-12-12")).toBe(false);
    expect(isPaused(pause, "2026-12-09")).toBe(false);
    expect(isPaused(pause, "2026-12-10")).toBe(true);
    expect(isPaused(pause, "2026-12-16")).toBe(true);
    expect(isPaused(pause, "2026-12-17")).toBe(false);
    // A day, its date and the word before it never split across lines (no-break spaces).
    expect(pauseText(pause, "2026-12-12")).toBe("הפסקה עד יום ד׳ 16/12");
    expect(pauseText(pause, "2026-12-14")).toBe("הפסקה עד יום ד׳");
    expect(pauseText(pause, "2026-12-02")).toBe("הפסקה מ־יום ה׳ 10/12 עד יום ד׳ 16/12");
    expect(pauseText({ from: "2027-01-03", to: "2027-01-06" }, "2026-12-28")).toBe(
      "הפסקה מ־יום א׳ 03/01/2027 עד יום ד׳ 06/01/2027",
    );
    expect(pauseEndLabel(pause, "2026-12-02")).toBe("ביטול ההפסקה");
    expect(pauseEndLabel(pause, "2026-12-10")).toBe("חזרנו, מסיימים את ההפסקה");
    expect(pauseEndLabel(pause, "2026-12-12")).toBe("חזרנו, מסיימים את ההפסקה");
  });

  it("is saved, changed, and read back", async () => {
    const db = getDb();
    expect(await loadPause(db, NOW)).toBeUndefined();
    expect(await savePause(db, { from: "x", to: "y" }, NOW)).toMatchObject({ ok: false });
    expect(await savePause(db, { from: "10/12/2026", to: "16/12/2026" }, NOW)).toMatchObject({ ok: true });
    expect(await loadPause(db, NOW)).toEqual(pause);
    await savePause(db, { from: "10/12/2026", to: "20/12/2026" }, NOW);
    expect(await loadPause(db, NOW)).toEqual({ from: "2026-12-10", to: "2026-12-20" });
  });

  it("settles the chore clocks when it is over", async () => {
    const db = getDb();
    const done = at("2026-12-01");
    const a = await addChore(db, base, done);
    const never = await addChore(db, { ...base, name: "ב" }, done);
    if (!a.ok || !never.ok) throw new Error("not saved");
    await db.repo<Chore>("chores").update(a.chore.id, { lastDoneAt: done });
    const late = await addChore(db, { ...base, name: "ג" }, at("2026-12-25"));
    if (!late.ok) throw new Error("not saved");
    await db.repo<Chore>("chores").update(late.chore.id, { lastDoneAt: at("2026-12-25") });
    await savePause(db, { from: "10/12/2026", to: "16/12/2026" }, NOW);
    const after = at("2026-12-17");
    expect(await loadPause(db, after)).toBeUndefined();
    expect(Math.round(((await getChore(db, a.chore.id))!.lastDoneAt! - done) / DAY_MS)).toBe(7);
    expect((await getChore(db, never.chore.id))!.lastDoneAt).toBeNull();
    expect((await getChore(db, late.chore.id))!.lastDoneAt).toBe(at("2026-12-25"));
    // Settled once only.
    expect(await loadPause(db, after)).toBeUndefined();
    expect(Math.round(((await getChore(db, a.chore.id))!.lastDoneAt! - done) / DAY_MS)).toBe(7);
  });

  it("ends today: the days away count, nothing else", async () => {
    const db = getDb();
    const done = at("2026-12-01");
    const a = await addChore(db, base, done);
    if (!a.ok) throw new Error("not saved");
    await db.repo<Chore>("chores").update(a.chore.id, { lastDoneAt: done });
    await endPause(db, NOW);
    await savePause(db, { from: "10/12/2026", to: "20/12/2026" }, NOW);
    await endPause(db, at("2026-12-05"));
    expect(await loadPause(db, at("2026-12-05"))).toBeUndefined();
    expect((await getChore(db, a.chore.id))!.lastDoneAt).toBe(done);
    await savePause(db, { from: "10/12/2026", to: "20/12/2026" }, NOW);
    await endPause(db, at("2026-12-13"));
    expect(await loadPause(db, at("2026-12-13"))).toBeUndefined();
    expect(Math.round(((await getChore(db, a.chore.id))!.lastDoneAt! - done) / DAY_MS)).toBe(3);
  });
});
