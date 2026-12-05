import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { firstName } from "@/lib/users";
import {
  DAY_MS,
  dayTitle,
  daySub,
  expectedFor,
  getChore,
  isDay,
  loadChores,
  loadDay,
  logsForDay,
  markDone,
  markDoneOn,
  noonOf,
  parseDay,
  progressLine,
  undoLog,
  undoToday,
  weekRangeText,
  weekStrip,
  type Chore,
  type ChoreLog,
} from "./chores";
import { addMeal } from "./meals";
import { addTask, openMealTasks } from "./meal-tasks";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-02, 12:00 in Jerusalem (UTC+2).
const NOW = Date.parse("2026-12-02T10:00:00Z");
const chore = (id: string, o: Partial<Chore> = {}): Chore => ({
  id,
  name: id,
  intervalDays: 7,
  lastDoneAt: NOW,
  effort: "small",
  minutes: null,
  weekday: null,
  createdAt: 0,
  ...o,
});
const ids = (cs: Chore[]) => cs.map((c) => c.id);

describe("progressLine", () => {
  it("counts done of total, says so when all are done, and is empty with no chores", () => {
    expect(progressLine(0, 3)).toBe("נעשו 0 מתוך 3");
    expect(progressLine(2, 3)).toBe("נעשו 2 מתוך 3");
    expect(progressLine(3, 3)).toBe("הכול נעשה היום");
    expect(progressLine(0, 0)).toBe("");
  });
});

describe("day helpers", () => {
  it("isDay accepts real calendar dates only", () => {
    expect(isDay("2026-12-02")).toBe(true);
    expect(isDay("2026-02-30")).toBe(false);
    expect(isDay("2026-13-01")).toBe(false);
    expect(isDay("2026-1-1")).toBe(false);
    expect(isDay("nope")).toBe(false);
  });
  it("noonOf is 12:00 in Israel, winter and summer", () => {
    expect(noonOf("2026-12-02")).toBe(Date.parse("2026-12-02T10:00:00Z"));
    expect(noonOf("2026-07-01")).toBe(Date.parse("2026-07-01T09:00:00Z"));
  });
  it("parseDay keeps a good day and falls back to today", () => {
    expect(parseDay("2026-12-01", "2026-12-02")).toBe("2026-12-01");
    expect(parseDay(undefined, "2026-12-02")).toBe("2026-12-02");
    expect(parseDay("", "2026-12-02")).toBe("2026-12-02");
    expect(parseDay("garbage", "2026-12-02")).toBe("2026-12-02");
    expect(parseDay("2030-01-01", "2026-12-02")).toBe("2026-12-02");
    expect(parseDay("2020-01-01", "2026-12-02")).toBe("2026-12-02");
  });
  it("dayTitle says today, yesterday, tomorrow, else the weekday", () => {
    expect(dayTitle("2026-12-02", "2026-12-02")).toBe("היום");
    expect(dayTitle("2026-12-01", "2026-12-02")).toBe("אתמול");
    expect(dayTitle("2026-12-03", "2026-12-02")).toBe("מחר");
    expect(dayTitle("2026-11-20", "2026-12-02")).toBe("יום שישי");
    expect(dayTitle("2026-12-08", "2026-12-02")).toBe("יום שלישי");
  });
  it("daySub is the date, with the weekday under היום/אתמול/מחר and the year only when it is not this year", () => {
    expect(daySub("2026-12-02", "2026-12-02")).toBe("יום רביעי, 2 בדצמבר");
    expect(daySub("2026-12-03", "2026-12-02")).toBe("יום חמישי, 3 בדצמבר");
    expect(daySub("2026-12-08", "2026-12-02")).toBe("8 בדצמבר");
    expect(daySub("2027-01-05", "2026-12-02")).toBe("5 בינואר 2027");
  });
  it("weekStrip is Sunday to Saturday with today, selected and done marked", () => {
    const strip = weekStrip("2026-12-01", "2026-12-02", new Set(["2026-11-29", "2026-12-02"]));
    expect(strip.map((d) => d.date)).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(strip.map((d) => d.label)).toEqual(["א׳", "ב׳", "ג׳", "ד׳", "ה׳", "ו׳", "ש׳"]);
    expect(strip.map((d) => d.num)).toEqual([29, 30, 1, 2, 3, 4, 5]);
    expect(strip.filter((d) => d.today).map((d) => d.date)).toEqual(["2026-12-02"]);
    expect(strip.filter((d) => d.selected).map((d) => d.date)).toEqual(["2026-12-01"]);
    expect(strip.filter((d) => d.done).map((d) => d.date)).toEqual(["2026-11-29", "2026-12-02"]);
  });
  it("weekRangeText is the first and last day", () => {
    expect(weekRangeText(weekStrip("2026-12-01", "2026-12-02", new Set()))).toBe("29/11 – 05/12");
  });
  it("weekStrip on a Sunday starts that day", () => {
    expect(weekStrip("2026-11-29", "2026-12-02", new Set())[0].date).toBe("2026-11-29");
  });
});

describe("expectedFor", () => {
  it("is empty for today and past days", () => {
    expect(expectedFor([chore("a", { intervalDays: 1 })], "2026-12-02", NOW)).toEqual([]);
    expect(expectedFor([chore("a", { intervalDays: 1 })], "2026-11-30", NOW)).toEqual([]);
  });
  it("lists a chore on the day its wear reaches due, and again when it comes round", () => {
    const a = chore("a", { intervalDays: 2 });
    expect(ids(expectedFor([a], "2026-12-03", NOW))).toEqual([]);
    expect(ids(expectedFor([a], "2026-12-04", NOW))).toEqual(["a"]);
    // Done on Friday noon in the walk; Shabbat has nothing, so it is next on Sunday, then two days later.
    expect(ids(expectedFor([a], "2026-12-05", NOW))).toEqual([]);
    expect(ids(expectedFor([a], "2026-12-06", NOW))).toEqual(["a"]);
    expect(ids(expectedFor([a], "2026-12-07", NOW))).toEqual([]);
    expect(ids(expectedFor([a], "2026-12-08", NOW))).toEqual(["a"]);
  });
  it("counts a chore that was never done as due", () => {
    expect(ids(expectedFor([chore("a", { lastDoneAt: null })], "2026-12-03", NOW))).toEqual(["a"]);
  });
  it("puts a fixed weekday chore on its day, and never on Shabbat", () => {
    const sun = chore("sun", { weekday: 0 });
    const sat = chore("sat", { weekday: 6 });
    expect(ids(expectedFor([sun, sat], "2026-12-06", NOW))).toEqual(["sun"]);
    expect(ids(expectedFor([sun, sat], "2026-12-05", NOW))).toEqual([]);
    expect(ids(expectedFor([sun], "2026-12-04", NOW))).toEqual([]);
  });
  it("shows at most 3 and one heavy, the most worn first", () => {
    const list = [
      chore("h1", { effort: "heavy", intervalDays: 1, lastDoneAt: NOW - 5 * DAY_MS }),
      chore("h2", { effort: "heavy", intervalDays: 1, lastDoneAt: NOW - 4 * DAY_MS }),
      chore("a", { intervalDays: 1, lastDoneAt: NOW - 3 * DAY_MS }),
      chore("b", { intervalDays: 1, lastDoneAt: NOW - 2 * DAY_MS }),
      chore("c", { intervalDays: 1, lastDoneAt: NOW - 1 * DAY_MS }),
    ];
    expect(ids(expectedFor(list, "2026-12-03", NOW))).toEqual(["h1", "a", "b"]);
  });
  it("a fixed heavy chore takes the heavy place", () => {
    const list = [
      chore("fixed", { weekday: 4, effort: "heavy" }),
      chore("h", { effort: "heavy", intervalDays: 1, lastDoneAt: null }),
      chore("a", { intervalDays: 1, lastDoneAt: null }),
    ];
    expect(ids(expectedFor(list, "2026-12-03", NOW))).toEqual(["fixed", "a"]);
  });
  it("puts meal tasks first, also on Shabbat, and does not repeat a chore of the same name", () => {
    const meals = [
      { day: "2026-12-03", id: "meal:m:t", name: "כלים", mealName: "ארוחה" },
      { day: "2026-12-05", id: "meal:m:u", name: "פרחים", mealName: "ארוחה" },
    ];
    const list = [chore("dishes", { name: "כלים", intervalDays: 1, lastDoneAt: null }), chore("b", { intervalDays: 1, lastDoneAt: null })];
    expect(ids(expectedFor(list, "2026-12-03", NOW, meals))).toEqual(["meal:m:t", "b"]);
    expect(ids(expectedFor(list, "2026-12-05", NOW, meals))).toEqual(["meal:m:u"]);
    expect(expectedFor(list, "2026-12-03", NOW, meals)[0].mealName).toBe("ארוחה");
  });
  it("shows no more than 3 meal tasks", () => {
    const meals = ["a", "b", "c", "d"].map((n) => ({ day: "2026-12-03", id: `meal:m:${n}`, name: n, mealName: "ארוחה" }));
    expect(expectedFor([], "2026-12-03", NOW, meals)).toHaveLength(3);
  });
});

describe("markDoneOn", () => {
  it("records a past day at noon and moves lastDoneAt only when newer", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const old = (await getChore(db, "starter-0"))!;
    await db.repo<Chore>("chores").mutate("starter-0", () => ({ lastDoneAt: noonOf("2026-11-01") }));
    const r = await markDoneOn(db, "starter-0", "2026-12-01", "a@x.com", NOW);
    expect(r).toMatchObject({ previous: noonOf("2026-11-01") });
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(noonOf("2026-12-01"));
    // An older day does not move it back.
    await markDoneOn(db, "starter-0", "2026-11-20", "a@x.com", NOW);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(noonOf("2026-12-01"));
    expect((await logsForDay(db, "2026-11-20")).map((l) => [l.choreId, l.doneAt, l.card])).toEqual([["starter-0", noonOf("2026-11-20"), false]]);
    expect(old.name).toBeTruthy();
  });
  it("moves a never-done chore", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    await db.repo<Chore>("chores").mutate("starter-1", () => ({ lastDoneAt: null }));
    await markDoneOn(db, "starter-1", "2026-12-01", "a@x.com", NOW);
    expect((await getChore(db, "starter-1"))?.lastDoneAt).toBe(noonOf("2026-12-01"));
  });
  it("refuses a bad day, a future day and a missing chore", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    expect(await markDoneOn(db, "starter-0", "nope", "a@x.com", NOW)).toBeUndefined();
    expect(await markDoneOn(db, "starter-0", "2026-12-03", "a@x.com", NOW)).toBeUndefined();
    expect(await markDoneOn(db, "gone", "2026-12-01", "a@x.com", NOW)).toBeUndefined();
    expect(await logsForDay(db, "2026-12-03")).toEqual([]);
  });
  it("uses the real clock when none is given", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    expect(await markDoneOn(db, "starter-0", "2000-01-01", "a@x.com")).toBeDefined();
  });
});

describe("undoLog", () => {
  it("restores the newest remaining log, or the value before, or null", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const before = (await getChore(db, "starter-0"))!.lastDoneAt;
    const one = (await markDoneOn(db, "starter-0", "2026-12-01", "a@x.com", NOW))!;
    expect(await undoLog(db, one.logId, "a@x.com")).toBe(true);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(before);

    // Never done and no other log: null.
    await db.repo<Chore>("chores").mutate("starter-1", () => ({ lastDoneAt: null }));
    const two = (await markDoneOn(db, "starter-1", "2026-12-01", "a@x.com", NOW))!;
    await undoLog(db, two.logId);
    expect((await getChore(db, "starter-1"))?.lastDoneAt).toBeNull();
  });
  it("is correct when a newer log exists", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const old = (await markDoneOn(db, "starter-0", "2026-11-28", "a@x.com", NOW))!;
    await markDoneOn(db, "starter-0", "2026-12-01", "a@x.com", NOW);
    // Undo the older one: the newer time stays.
    await undoLog(db, old.logId);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(noonOf("2026-12-01"));
  });
  it("falls back to the older log when the newest is removed", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    await db.repo<Chore>("chores").mutate("starter-0", () => ({ lastDoneAt: null }));
    await markDoneOn(db, "starter-0", "2026-11-28", "a@x.com", NOW);
    const newest = (await markDoneOn(db, "starter-0", "2026-12-01", "a@x.com", NOW))!;
    await undoLog(db, newest.logId);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(noonOf("2026-11-28"));
  });
  it("uses the tap before it for an old log without previous", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const logs = db.repo<ChoreLog>("chore-log");
    await logs.create({ choreId: "starter-0", doneAt: NOW - 3 * DAY_MS, by: "a@x.com", card: true });
    const last = await logs.create({ choreId: "starter-0", doneAt: NOW, by: "a@x.com", card: true });
    await db.repo<Chore>("chores").mutate("starter-0", () => ({ lastDoneAt: NOW }));
    await undoLog(db, last.id);
    expect((await getChore(db, "starter-0"))?.lastDoneAt).toBe(NOW - 3 * DAY_MS);
  });
  it("returns false for a missing log, and still removes a log of a deleted chore", async () => {
    const db = getDb();
    expect(await undoLog(db, "nope")).toBe(false);
    const orphan = await db.repo<ChoreLog>("chore-log").create({ choreId: "gone", doneAt: NOW, by: "a@x.com", card: false });
    expect(await undoLog(db, orphan.id)).toBe(true);
    expect(await db.repo<ChoreLog>("chore-log").get(orphan.id)).toBeUndefined();
  });
  it("undoToday goes through it", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    await markDone(db, "starter-0", "a@x.com", NOW);
    expect(await undoToday(db, "starter-0", NOW)).toBe(true);
    expect(await logsForDay(db, "2026-12-02")).toEqual([]);
  });
});

describe("logsForDay and loadDay", () => {
  it("lists one day's logs with chore names, oldest first, without meal ticks or deleted chores", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    await markDone(db, "starter-0", "a@x.com", NOW);
    await markDone(db, "starter-1", "a@x.com", NOW + 1000);
    await markDone(db, "starter-2", "a@x.com", NOW + 1000 + DAY_MS);
    const logs = db.repo<ChoreLog>("chore-log");
    await logs.create({ choreId: "meal:x:y", doneAt: NOW, by: "a@x.com", card: false });
    await logs.create({ choreId: "gone", doneAt: NOW, by: "a@x.com", card: false });
    const day = await logsForDay(db, "2026-12-02");
    expect(day.map((l) => l.choreId)).toEqual(["starter-0", "starter-1"]);
    expect(day[0].name).toBe("כלים");
  });
  it("breaks a tie by id", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const logs = db.repo<ChoreLog>("chore-log");
    await logs.set("b", { choreId: "starter-0", doneAt: NOW, by: "a@x.com", card: false });
    await logs.set("a", { choreId: "starter-1", doneAt: NOW, by: "a@x.com", card: false });
    expect((await logsForDay(db, "2026-12-02")).map((l) => l.id)).toEqual(["a", "b"]);
  });
  it("loads a past day: title, strip with a done dot, who did it, choices", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    await markDoneOn(db, "starter-0", "2026-12-01", "dana@x.com", NOW);
    const data = await loadDay(db, "2026-12-01", NOW);
    expect(data).toMatchObject({ day: "2026-12-01", kind: "past", title: "אתמול", sub: "יום שלישי, 1 בדצמבר", prevWeek: "2026-11-24", nextWeek: "2026-12-08", shabbat: false, expected: [] });
    expect(data.logs).toEqual([{ id: expect.any(String), choreId: "starter-0", name: "כלים", who: firstName(undefined, "dana@x.com") }]);
    expect(data.strip.find((d) => d.date === "2026-12-01")).toMatchObject({ done: true, selected: true });
    expect(data.strip.find((d) => d.date === "2026-12-02")).toMatchObject({ done: false, today: true });
    await db.repo<Chore>("chores").set("zz", { ...chore("zz"), name: "כלים" });
    await db.repo<Chore>("chores").set("yy", { ...chore("yy"), name: "כלים" });
    expect((await loadDay(db, "2026-12-01", NOW)).choices.filter((c) => c.name === "כלים").map((c) => c.id)).toEqual(["yy", "zz"]);
    // A chore already logged that day is not offered again.
    expect(data.choices.map((c) => c.name)).not.toContain("כלים");
    expect(data.choices.map((c) => c.name)).toEqual([...data.choices.map((c) => c.name)].sort((a, b) => a.localeCompare(b, "he")));
  });
  it("loads today, and a future Shabbat with its expected list", async () => {
    const db = getDb();
    expect(await loadDay(db, "2026-12-02", NOW)).toMatchObject({ kind: "today", title: "היום", expected: [] });
    const sat = await loadDay(db, "2026-12-05", NOW);
    expect(sat).toMatchObject({ kind: "future", shabbat: true, expected: [] });
    const thu = await loadDay(db, "2026-12-03", NOW);
    expect(thu.title).toBe("מחר");
    expect(thu.expected.length).toBeGreaterThan(0);
    expect(thu.expected.length).toBeLessThanOrEqual(3);
    expect(thu.expected[0]).toEqual({ id: expect.any(String), name: expect.any(String), sub: expect.any(String) });
  });
  it("uses the real clock when none is given", async () => {
    expect((await loadDay(getDb(), "2000-01-01")).kind).toBe("past");
  });
});

describe("openMealTasks", () => {
  it("lists tasks not ticked yet with their day", async () => {
    const db = getDb();
    const meal = await addMeal(db, { name: "ארוחת שישי", date: "11/12/2026", time: "20:00", guests: "4" });
    if (!meal.ok) throw new Error("setup");
    const later = await addMeal(db, { name: "ארוחת שבת", date: "12/12/2026", time: "13:00", guests: "4" });
    if (!later.ok) throw new Error("setup");
    await addTask(db, later.meal.id, "פרחים", "morning", "prep");
    await addTask(db, meal.meal.id, "מגבות", "dayBefore", "house");
    expect(await openMealTasks(db)).toMatchObject([
      { day: "2026-12-10", name: "מגבות", mealName: "ארוחת שישי" },
      { day: "2026-12-12", name: "פרחים", mealName: "ארוחת שבת" },
    ]);
  });
});
