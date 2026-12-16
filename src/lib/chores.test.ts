import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addChore,
  parseLastDone,
  CHORE_ERRORS,
  choreSub,
  doneToday,
  INTERVAL_MISSING,
  linkExpenses,
  markDoneOn,
  undoLog,
  clock,
  DAY_MS,
  deleteChore,
  deletedChoreName,
  restoreChore,
  whenText,
  fillOf,
  getChore,
  groupChores,
  intervalText,
  isDue,
  isPreset,
  PRESETS,
  isShabbat,
  loadChores,
  markDone,
  minutesText,
  choresText,
  idleText,
  pickToday,
  stableOrder,
  rowOf,
  seedChores,
  STARTERS,
  toneOf,
  undoDone,
  undoToday,
  updateChore,
  validateChore,
  wear,
  weekdayOf,
  weekDots,
  dayOf,
  type Chore,
  type ChoreLog,
} from "./chores";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-02, 12:00 in Jerusalem (UTC+2).
const NOW = Date.parse("2026-12-02T10:00:00Z");
const ago = (days: number) => NOW - days * DAY_MS;

const chore = (id: string, o: Partial<Chore> = {}): Chore => ({
  id,
  name: id,
  intervalDays: 7,
  lastDoneAt: ago(7),
  effort: "small",
  minutes: null,
  weekday: null,
  createdAt: 0,
  ...o,
});
const log = (choreId: string, doneAt: number, o: Partial<ChoreLog> = {}): ChoreLog => ({
  id: `${choreId}-${doneAt}`,
  choreId,
  doneAt,
  by: "a@x.com",
  card: true,
  ...o,
});

describe("freshness", () => {
  it("is time since last done over the interval", () => {
    expect(wear(chore("a", { lastDoneAt: ago(3.5) }), NOW)).toBe(0.5);
    expect(wear(chore("a", { lastDoneAt: ago(14) }), NOW)).toBe(2);
  });
  it("counts never done as exactly due, and a future time as fresh", () => {
    expect(wear(chore("a", { lastDoneAt: null }), NOW)).toBe(1);
    expect(wear(chore("a", { lastDoneAt: NOW + DAY_MS }), NOW)).toBe(0);
  });
  it("is due from 1", () => {
    expect(isDue(chore("a", { lastDoneAt: ago(7) }), NOW)).toBe(true);
    expect(isDue(chore("a", { lastDoneAt: ago(6.9) }), NOW)).toBe(false);
  });
  it("tones: sage, ochre, rose", () => {
    expect(toneOf(0.99)).toBe("fresh");
    expect(toneOf(1)).toBe("time");
    expect(toneOf(1.99)).toBe("time");
    expect(toneOf(2)).toBe("past");
  });
  it("fill is full when fresh, empties as it gets due, and keeps a short bar", () => {
    expect(fillOf(0)).toBe(100);
    expect(fillOf(0.456)).toBe(54);
    expect(fillOf(0.95)).toBe(8);
    expect(fillOf(1)).toBe(8);
    expect(fillOf(3)).toBe(8);
  });
});

describe("words", () => {
  it("names the interval", () => {
    expect(intervalText(1)).toBe("כל יום");
    expect(intervalText(2)).toBe("כל יומיים");
    expect(intervalText(7)).toBe("כל שבוע");
    expect(intervalText(14)).toBe("כל שבועיים");
    expect(intervalText(21)).toBe("כל 3 שבועות");
    expect(intervalText(30)).toBe("כל חודש");
    expect(intervalText(10)).toBe("כל 10 ימים");
    expect(intervalText(42)).toBe("כל 42 ימים");
  });
  it("minutes and the small line", () => {
    expect(minutesText(null)).toBe("");
    expect(minutesText(10)).toBe("10 דק׳");
    expect(choreSub({ intervalDays: 21, minutes: 20 })).toBe("כל 3 שבועות · 20 דק׳");
    expect(choreSub({ intervalDays: 1, minutes: null })).toBe("כל יום");
  });
});

describe("clock", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("is the real time unless the memory test backend pins it", () => {
    expect(Math.abs(clock({}) - Date.now())).toBeLessThan(1000);
    expect(clock({ DATA_BACKEND: "memory", CHORES_TEST_NOW: String(NOW) })).toBe(NOW);
    expect(Math.abs(clock({ DATA_BACKEND: "firestore", CHORES_TEST_NOW: String(NOW) }) - Date.now())).toBeLessThan(1000);
    expect(Math.abs(clock({ DATA_BACKEND: "memory", CHORES_TEST_NOW: "abc" }) - Date.now())).toBeLessThan(1000);
    expect(Math.abs(clock({ DATA_BACKEND: "memory" }) - Date.now())).toBeLessThan(1000);
  });
  it("is used when no time is given", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    const db = getDb();
    await loadChores(db);
    const first = (await loadChores(db)).today.cards[0].chore;
    const done = (await markDone(db, first.id, "a@x.com"))!;
    expect(done.previous).toBeNull();
    const added = (await addChore(db, { name: "x", intervalDays: "2", effort: "tiny" })) as { ok: true; chore: Chore };
    expect(Math.abs(added.chore.createdAt - Date.now())).toBeLessThan(5000);
    expect(added.chore.createdAt).toBe(NOW);
  });
});

describe("rowOf", () => {
  it("has what a card draws", () => {
    expect(rowOf(chore("a", { name: "כלים", intervalDays: 1, lastDoneAt: ago(1.5), minutes: 10 }), NOW)).toEqual({
      id: "a",
      name: "כלים",
      sub: "הגיע הזמן · כל יום · 10 דק׳",
      tone: "time",
      fill: 8,
      fixed: false,
    });
    expect(rowOf(chore("b", { lastDoneAt: ago(1.75) }), NOW)).toMatchObject({ tone: "fresh", fill: 75, sub: "נעשה לפני 2 ימים · כל שבוע" });
  });
  it("a meal task card keeps only the meal name", () => {
    expect(rowOf(chore("m", { mealName: "ארוחת שבת" }), NOW).sub).toBe("ארוחת שבת");
  });
});

describe("whenText", () => {
  const w = (o: Partial<Chore>) => whenText(chore("a", o), NOW);
  it("says when it was done, or how late it is", () => {
    expect(w({ lastDoneAt: null })).toBe("עוד לא נעשה");
    expect(w({ lastDoneAt: NOW - 1000 })).toBe("נעשה היום");
    expect(w({ lastDoneAt: ago(1) })).toBe("נעשה אתמול");
    expect(w({ lastDoneAt: ago(3) })).toBe("נעשה לפני 3 ימים");
    expect(w({ lastDoneAt: ago(7.2) })).toBe("הגיע הזמן");
    expect(w({ lastDoneAt: ago(8.1) })).toBe("נעשה לפני 8 ימים");
    expect(w({ lastDoneAt: ago(11.1) })).toBe("נעשה לפני 11 ימים");
  });
  it("a fixed day is never late", () => {
    expect(w({ weekday: 1, lastDoneAt: ago(20) })).toBe("נעשה לפני 20 ימים");
    expect(w({ weekday: 1, lastDoneAt: null })).toBe("עוד לא נעשה");
  });
});

describe("groupChores", () => {
  it("groups by how often, most worn first, leaving out empty groups", () => {
    const groups = groupChores(
      [
        chore("m", { intervalDays: 30, lastDoneAt: ago(10) }),
        chore("d", { intervalDays: 1, lastDoneAt: ago(1) }),
        chore("w1", { intervalDays: 7, lastDoneAt: ago(3) }),
        chore("w2", { intervalDays: 10, lastDoneAt: ago(10) }),
      ],
      NOW,
    );
    expect(groups.map((g) => g.title)).toEqual(["כל יום-יומיים", "פעם בשבוע-שבועיים", "פעם בכמה זמן"]);
    expect(groups[1].chores.map((c) => c.id)).toEqual(["w2", "w1"]);
    const days = [3, 6, 7, 14, 15].map((d) => chore(`g${d}`, { intervalDays: d }));
    expect(groupChores(days, NOW).map((g) => [g.title, g.chores.map((c) => c.intervalDays).sort((a, b) => a - b)])).toEqual([
      ["כמה פעמים בשבוע", [3, 6]],
      ["פעם בשבוע-שבועיים", [7, 14]],
      ["פעם בכמה זמן", [15]],
    ]);
    expect(groupChores([chore("d", { intervalDays: 2 })], NOW).map((g) => g.title)).toEqual(["כל יום-יומיים"]);
  });
  it("groups fixed-day chores by days a week", () => {
    const fixed = (id: string, weekdays: number[]) => chore(id, { intervalDays: 7, weekday: weekdays[0], weekdays });
    const titleOf = (c: Chore) => groupChores([c], NOW)[0].title;
    expect(titleOf(fixed("one", [3]))).toBe("פעם בשבוע-שבועיים");
    expect(titleOf(fixed("two", [0, 3]))).toBe("כמה פעמים בשבוע");
    expect(titleOf(fixed("four", [0, 1, 2, 3]))).toBe("כמה פעמים בשבוע");
    expect(titleOf(fixed("five", [0, 1, 2, 3, 4]))).toBe("כל יום-יומיים");
    expect(titleOf(fixed("seven", [0, 1, 2, 3, 4, 5, 6]))).toBe("כל יום-יומיים");
    expect(titleOf(chore("legacy", { intervalDays: 7, weekday: 2 }))).toBe("פעם בשבוע-שבועיים");
  });
  it("breaks ties by name, then id", () => {
    const same = { intervalDays: 7, lastDoneAt: ago(7) };
    const groups = groupChores([chore("2", { ...same, name: "ב" }), chore("1", { ...same, name: "ב" }), chore("3", { ...same, name: "א" })], NOW);
    expect(groups[0].chores.map((c) => c.id)).toEqual(["3", "1", "2"]);
  });
});

describe("days (Asia/Jerusalem)", () => {
  it("uses Jerusalem midnight, not UTC", () => {
    expect(dayOf(Date.parse("2026-12-02T21:59:00Z"))).toBe("2026-12-02");
    expect(dayOf(Date.parse("2026-12-02T22:00:00Z"))).toBe("2026-12-03");
  });
  it("weekday and Shabbat", () => {
    expect(weekdayOf("2026-12-06")).toBe(0);
    expect(isShabbat(Date.parse("2026-12-05T10:00:00Z"))).toBe(true);
    // Friday 23:30 UTC is already Saturday in Jerusalem.
    expect(isShabbat(Date.parse("2026-12-04T22:30:00Z"))).toBe(true);
    expect(isShabbat(Date.parse("2026-12-05T22:30:00Z"))).toBe(false);
    expect(isShabbat(NOW)).toBe(false);
  });
});

describe("week row", () => {
  it("is Sunday first, fills days with anything done, dashes today", () => {
    const dots = weekDots([log("a", ago(1)), log("b", ago(1) + 1000), log("c", ago(3))], NOW);
    expect(dots.map((d) => d.date)).toEqual([
      "2026-11-29",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
    ]);
    expect(dots.map((d) => d.label).join("")).toBe("אבגדהוש");
    expect(dots.map((d) => d.filled)).toEqual([true, false, true, false, false, false, false]);
    expect(dots.filter((d) => d.today).map((d) => d.date)).toEqual(["2026-12-02"]);
  });
  it("starts the week on Sunday even on a Sunday", () => {
    const sunday = Date.parse("2026-12-06T08:00:00Z");
    expect(weekDots([], sunday)[0]).toMatchObject({ date: "2026-12-06", today: true });
  });
});

describe("stableOrder", () => {
  it.each([
    [[], ["a", "b"], ["a", "b"]],
    [["a", "b", "c"], ["c", "a", "b"], ["a", "b", "c"]],
    [["a", "b"], ["b", "x", "a"], ["a", "b", "x"]],
    [["a", "b", "c"], ["c", "a"], ["a", "c"]],
    [["a"], [], []],
  ])("%j + %j -> %j", (prev, ids, want) => {
    expect(stableOrder(prev, ids)).toEqual(want);
  });
});

describe("pickToday", () => {
  const due = (id: string, days: number, o: Partial<Chore> = {}) => chore(id, { intervalDays: 7, lastDoneAt: ago(days), ...o });

  it("shows only as many as are really due, never pads", () => {
    const t = pickToday([due("a", 8), chore("b", { lastDoneAt: ago(1) })], [], NOW);
    expect(t.cards.map((c) => c.chore.id)).toEqual(["a"]);
    expect(t.more).toBe(0);
    expect(t.allClear).toBe(false);
  });
  it("shows nothing when nothing is worn", () => {
    const t = pickToday([chore("b", { lastDoneAt: ago(1) })], [], NOW);
    expect(t).toMatchObject({ cards: [], more: 0, allClear: true });
    expect(t.bonus).toBeUndefined();
    expect(pickToday([], [], NOW).allClear).toBe(true);
  });
  it("picks the most worn, max 3, and counts the rest", () => {
    const t = pickToday([due("a", 8), due("b", 20), due("c", 10), due("d", 9), due("e", 7)], [], NOW);
    expect(t.cards.map((c) => c.chore.id)).toEqual(["b", "c", "d"]);
    expect(t.more).toBe(2);
  });
  it("allows at most one heavy", () => {
    const t = pickToday(
      [due("h1", 30, { effort: "heavy" }), due("h2", 20, { effort: "heavy" }), due("a", 8), due("b", 8.5)],
      [],
      NOW,
    );
    expect(t.cards.map((c) => c.chore.id)).toEqual(["h1", "b", "a"]);
    expect(t.more).toBe(1);
  });
  it("keeps a chore done today on its card, and does not pull in another", () => {
    const chores = [due("a", 8), due("b", 9), due("c", 10), due("d", 7)];
    const doneC = { ...chores[2], lastDoneAt: NOW };
    const t = pickToday([chores[0], chores[1], doneC, chores[3]], [log("c", NOW)], NOW);
    expect(t.cards.map((c) => [c.chore.id, c.done])).toEqual([["c", true], ["b", false], ["a", false]]);
    expect(t.more).toBe(1);
    expect(t.bonus).toBeUndefined();
  });
  it("keeps the one-heavy rule when the heavy one is already done", () => {
    const doneH = due("h1", 0, { effort: "heavy", lastDoneAt: NOW });
    const t = pickToday([doneH, due("h2", 20, { effort: "heavy" }), due("a", 8)], [log("h1", NOW)], NOW);
    expect(t.cards.map((c) => c.chore.id)).toEqual(["h1", "a"]);
    expect(t.more).toBe(1);
  });
  it("when all cards are done: clear, and one optional bonus (lightest-weight, most worn, not heavy)", () => {
    const a = due("a", 0, { lastDoneAt: NOW });
    const rest = [
      chore("fresh", { lastDoneAt: ago(1) }),
      chore("warm", { lastDoneAt: ago(5) }),
      chore("big", { lastDoneAt: ago(6), effort: "heavy" }),
    ];
    const t = pickToday([a, ...rest], [log("a", NOW)], NOW);
    expect(t.allClear).toBe(true);
    expect(t.cards).toHaveLength(1);
    expect(t.bonus?.id).toBe("warm");
  });
  it("offers the bonus once, and not when there is none", () => {
    const a = due("a", 0, { lastDoneAt: NOW });
    const w = chore("warm", { lastDoneAt: NOW });
    expect(pickToday([a, w], [log("a", NOW), log("warm", NOW, { card: false })], NOW).bonus).toBeUndefined();
    expect(pickToday([a], [log("a", NOW)], NOW).bonus).toBeUndefined();
  });
  it("ignores yesterday's logs and chores that no longer exist", () => {
    const t = pickToday([due("a", 8)], [log("a", ago(1)), log("gone", NOW)], NOW);
    expect(t.cards.map((c) => [c.chore.id, c.done])).toEqual([["a", false]]);
  });
  it("suggests nothing on Shabbat", () => {
    const shabbat = Date.parse("2026-12-05T10:00:00Z");
    const t = pickToday([chore("a", { lastDoneAt: shabbat - 30 * DAY_MS })], [], shabbat);
    expect(t).toEqual({ cards: [], more: 0, allClear: true, shabbat: true, paused: false, empty: false });
  });
  it("choresText shows progress, or why there are no cards", () => {
    const none = { cards: [], more: 0, allClear: true, shabbat: false, paused: false, empty: false };
    expect(choresText(none)).toBe("הכול נקי להיום");
    expect(choresText({ ...none, paused: true })).toBe("הפסקה");
    expect(idleText({ ...none, paused: true })).toBe("");
    expect(choresText({ ...none, shabbat: true })).toBe("שבת");
    expect(choresText({ ...none, empty: true })).toBe("אין מטלות");
    expect(idleText(none)).toBe("הכול נקי להיום");
    expect(idleText({ ...none, shabbat: true })).toBe("שבת. אין מטלות היום");
    expect(idleText({ ...none, empty: true })).toBe("אין מטלות");
    expect(pickToday([], [], NOW).empty).toBe(true);
    const cards = [{ chore: chore("x"), done: true }, { chore: chore("y"), done: false }, { chore: chore("z"), done: false }];
    expect(choresText({ ...none, cards, allClear: false })).toBe("");
  });
});

describe("how often chips", () => {
  it("are concrete, in words", () => {
    expect(PRESETS.map((p) => [p.label, p.days])).toEqual([["כל יום", 1], ["כל שבוע", 7], ["כל שבועיים", 14], ["כל חודש", 30]]);
    for (const p of PRESETS) expect(p.label).toBe(intervalText(p.days));
  });
  it("knows which days are a chip", () => {
    expect(isPreset("14")).toBe(true);
    expect(isPreset("3")).toBe(false);
    expect(isPreset("")).toBe(false);
  });
});

describe("validateChore", () => {
  it("the big-task toggle decides the effort", () => {
    const base = { name: "x", intervalDays: "7", minutes: "" };
    expect(validateChore({ ...base, effort: "small", heavy: "on" })).toMatchObject({ ok: true, value: { effort: "heavy" } });
    expect(validateChore({ ...base, effort: "", heavy: "on" })).toMatchObject({ ok: true, value: { effort: "heavy" } });
    expect(validateChore({ ...base, effort: "heavy", heavy: "" })).toMatchObject({ ok: true, value: { effort: "small" } });
    expect(validateChore({ ...base, effort: "tiny", heavy: "" })).toMatchObject({ ok: true, value: { effort: "tiny" } });
    expect(validateChore({ ...base, heavy: "" })).toMatchObject({ ok: true, value: { effort: "small" } });
    expect(validateChore({ ...base, effort: "huge" })).toMatchObject({ ok: false });
  });
  const ok = { name: " כלים ", intervalDays: "3", effort: "tiny", minutes: "" };
  it("trims and parses", () => {
    expect(validateChore(ok)).toEqual({ ok: true, value: { name: "כלים", intervalDays: 3, effort: "tiny", minutes: null } });
    expect(validateChore({ ...ok, minutes: "15" })).toMatchObject({ ok: true, value: { minutes: 15 } });
  });
  it("reports each bad field", () => {
    const r = validateChore({ name: "  ", intervalDays: "0", effort: "huge", minutes: "x" });
    expect(r).toEqual({
      ok: false,
      errors: {
        name: expect.any(String),
        intervalDays: expect.any(String),
        effort: expect.any(String),
        minutes: expect.any(String),
      },
    });
  });
  it("handles missing fields and limits", () => {
    expect(validateChore({})).toMatchObject({ ok: false });
    expect(validateChore({ ...ok, name: "x".repeat(61) })).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
    expect(validateChore({ ...ok, intervalDays: "366" })).toMatchObject({ ok: false });
    expect(validateChore({ ...ok, intervalDays: "365" })).toMatchObject({ ok: true });
    expect(validateChore({ ...ok, minutes: "241" })).toMatchObject({ ok: false });
    expect(validateChore({ ...ok, intervalDays: "1.5" })).toMatchObject({ ok: false });
  });
});

describe("storage", () => {
  it("seeds the starter chores once, with a few due", async () => {
    const db = getDb();
    const data = await loadChores(db, NOW);
    expect(data.chores).toHaveLength(STARTERS.length + 1);
    expect(data.now).toBe(NOW);
    // Starters claim no past: no made-up "done N days ago".
    expect(data.chores.every((c) => c.lastDoneAt === null)).toBe(true);
    expect(data.chores.find((c) => c.name === "כלים")).toMatchObject({ lastDoneAt: null });
    expect(whenText(data.chores.find((c) => c.name === "כלים")!, NOW)).toBe("עוד לא נעשה");
    expect(data.chores.find((c) => c.name === "קרצוף מקלחת")).toMatchObject({ intervalDays: 21, minutes: 20, effort: "heavy" });
    expect(data.chores.find((c) => c.name === "כלים")).toMatchObject({ intervalDays: 1, minutes: null });
    expect(data.today.cards).toHaveLength(3);
    // Nothing was ever done, so the most frequent chores come first.
    expect(data.today.cards.map((c) => c.chore.name)).toEqual(["כלים", "ניגוב משטחים", "זבל ומחזור"]);
    expect(data.today.cards.filter((c) => c.chore.effort === "heavy").length).toBeLessThanOrEqual(1);
    expect(data.today.more).toBeGreaterThan(0);
    expect(data.dateText).toBe("יום רביעי, 2 בדצמבר");
    expect(data.dots).toHaveLength(7);

    await loadChores(db, NOW);
    expect((await loadChores(db, NOW)).chores).toHaveLength(STARTERS.length + 1);
  });

  it("does not bring starters back after they are deleted", async () => {
    const db = getDb();
    const { chores } = await loadChores(db, NOW);
    for (const c of chores) await deleteChore(db, c.id);
    await seedChores(db, NOW);
    expect((await loadChores(db, NOW)).chores).toHaveLength(0);
  });

  it("done, count, undo", async () => {
    const db = getDb();
    const first = (await loadChores(db, NOW)).today.cards[0].chore;
    const result = (await markDone(db, first.id, "a@x.com", NOW))!;
    expect(result.previous).toBe(first.lastDoneAt);
    expect((await getChore(db, first.id))?.lastDoneAt).toBe(NOW);

    const after = await loadChores(db, NOW + 1000);
    expect(after.today.cards[0]).toMatchObject({ done: true });
    expect(after.today.cards[0].chore.id).toBe(first.id);
    expect(after.dots.find((d) => d.today)?.filled).toBe(true);

    await undoDone(db, first.id, result.logId, result.previous);
    expect((await getChore(db, first.id))?.lastDoneAt).toBe(first.lastDoneAt);
    const undone = await loadChores(db, NOW + 2000);
    expect(undone.today.cards[0]).toMatchObject({ done: false });
  });

  it("unticks today's tap later, back to when it was done before", async () => {
    const db = getDb();
    const first = (await loadChores(db, NOW)).today.cards[0].chore;
    await markDone(db, first.id, "a@x.com", NOW);
    // An old duplicate (from before taps were once per day) is still handled.
    await db.repo<ChoreLog>("chore-log").create({ choreId: first.id, doneAt: NOW + 1000, by: "b@x.com", card: false, previous: NOW });
    await db.repo<Chore>("chores").update(first.id, { lastDoneAt: NOW + 1000 });
    // The latest tap goes first.
    expect(await undoToday(db, first.id, NOW + 60_000)).toBe(true);
    expect((await getChore(db, first.id))?.lastDoneAt).toBe(NOW);
    expect(await undoToday(db, first.id, NOW + 60_000)).toBe(true);
    expect((await getChore(db, first.id))?.lastDoneAt).toBe(first.lastDoneAt);
    expect((await loadChores(db, NOW + 61_000)).today.cards.find((c) => c.chore.id === first.id)).toMatchObject({ done: false });
    // Nothing done today: nothing to untick.
    expect(await undoToday(db, first.id, NOW + 62_000)).toBe(false);
  });

  it("untick on an old log without previous uses the tap before it, or never done", async () => {
    const db = getDb();
    const [a, b] = (await loadChores(db, NOW)).today.cards.map((c) => c.chore);
    const day = 24 * 60 * 60 * 1000;
    const logs = db.repo<ChoreLog>("chore-log");
    await logs.create({ choreId: a.id, doneAt: NOW - 5 * day, by: "a@x.com", card: true });
    await logs.create({ choreId: a.id, doneAt: NOW - 3 * day, by: "a@x.com", card: true });
    await logs.create({ choreId: a.id, doneAt: NOW, by: "a@x.com", card: true });
    await db.repo<Chore>("chores").mutate(a.id, () => ({ lastDoneAt: NOW }));
    expect(await undoToday(db, a.id, NOW)).toBe(true);
    expect((await getChore(db, a.id))?.lastDoneAt).toBe(NOW - 3 * day);

    await logs.create({ choreId: b.id, doneAt: NOW, by: "a@x.com", card: true });
    await db.repo<Chore>("chores").mutate(b.id, () => ({ lastDoneAt: NOW }));
    await undoToday(db, b.id, NOW);
    expect((await getChore(db, b.id))?.lastDoneAt).toBeNull();
  });

  it("untick leaves lastDoneAt alone when it changed since", async () => {
    const db = getDb();
    const a = (await loadChores(db, NOW)).today.cards[0].chore;
    await markDone(db, a.id, "a@x.com", NOW);
    await db.repo<Chore>("chores").mutate(a.id, () => ({ lastDoneAt: NOW + 9 }));
    expect(await undoToday(db, a.id, NOW + 10)).toBe(true);
    expect((await getChore(db, a.id))?.lastDoneAt).toBe(NOW + 9);
  });

  it("records a bonus as not due, and finishing all cards shows it", async () => {
    const db = getDb();
    for (const card of (await loadChores(db, NOW)).today.cards) await markDone(db, card.chore.id, "a@x.com", NOW);
    const data = await loadChores(db, NOW + 1000);
    expect(data.today.allClear).toBe(true);
    expect(data.today.bonus).toBeDefined();
    await markDone(db, data.today.bonus!.id, "b@x.com", NOW + 2000);
    expect((await loadChores(db, NOW + 3000)).today.bonus).toBeUndefined();
  });

  it("undo does nothing for a wrong log, a missing log, or when done again since", async () => {
    const db = getDb();
    const [a, b] = (await loadChores(db, NOW)).today.cards.map((c) => c.chore);
    const first = (await markDone(db, a.id, "a@x.com", NOW))!;
    await undoDone(db, b.id, first.logId, null);
    await undoDone(db, a.id, "missing", null);
    expect((await getChore(db, a.id))?.lastDoneAt).toBe(NOW);
    const later = NOW + 2 * DAY_MS;
    const second = (await markDone(db, a.id, "b@x.com", later))!;
    await undoDone(db, a.id, first.logId, first.previous);
    expect((await getChore(db, a.id))?.lastDoneAt).toBe(later);
    await undoDone(db, a.id, second.logId, second.previous);
    expect((await getChore(db, a.id))?.lastDoneAt).toBe(NOW);
  });

  it("done on a missing chore does nothing", async () => {
    expect(await markDone(getDb(), "nope", "a@x.com", NOW)).toBeUndefined();
  });

  it("add saves a chore nobody did yet; bad input saves nothing", async () => {
    const db = getDb();
    const r = await addChore(db, { name: "מדיח", intervalDays: "2", effort: "small", minutes: "5" }, NOW);
    expect(r).toMatchObject({ ok: true, chore: { name: "מדיח", lastDoneAt: null, minutes: 5, weekday: null } });
    const bad = await addChore(db, { name: "" }, NOW);
    expect(bad).toMatchObject({ ok: false, errors: { name: expect.any(String) } });
  });

  it("edit keeps the done time; missing id is not found; bad input is refused", async () => {
    const db = getDb();
    const added = (await addChore(db, { name: "מדיח", intervalDays: "2", effort: "small", minutes: "" }, NOW)) as { ok: true; chore: Chore };
    const edited = await updateChore(db, added.chore.id, { name: "מדיח כלים", intervalDays: "3", effort: "tiny", minutes: "" });
    expect(edited).toMatchObject({ ok: true, chore: { name: "מדיח כלים", intervalDays: 3, effort: "tiny", lastDoneAt: null } });
    expect(await updateChore(db, "nope", { name: "x", intervalDays: "1", effort: "tiny" })).toEqual({ ok: false, notFound: true });
    expect(await updateChore(db, added.chore.id, { name: "" })).toMatchObject({ ok: false, errors: expect.any(Object) });
  });

  it("delete hides it, undo brings it back with its history", async () => {
    const db = getDb();
    const added = (await addChore(db, { name: "x", intervalDays: "2", effort: "tiny" }, NOW)) as { ok: true; chore: Chore };
    const id = added.chore.id;
    await markDone(db, id, "a@x.com", NOW);
    await deleteChore(db, id, "a@x.com", NOW);
    expect(await getChore(db, id)).toBeUndefined();
    expect((await loadChores(db, NOW)).chores.map((c) => c.id)).not.toContain(id);
    expect(await deletedChoreName(db, id)).toBe("x");
    // A deleted chore cannot be changed.
    expect(await updateChore(db, id, { name: "y", intervalDays: "2", effort: "tiny" })).toEqual({ ok: false, notFound: true });

    expect(await restoreChore(db, id, "a@x.com")).toBe(true);
    expect(await deletedChoreName(db, id)).toBeUndefined();
    expect(await getChore(db, id)).toMatchObject({ name: "x", lastDoneAt: NOW });
    expect((await loadChores(db, NOW)).dots.length).toBeGreaterThan(0);
    // Not deleted any more: nothing to restore.
    expect(await restoreChore(db, id)).toBe(false);
    expect(await restoreChore(db, "nope")).toBe(false);
  });

  it("delete of a missing chore does nothing; deleting without an actor writes no audit line", async () => {
    const db = getDb();
    await deleteChore(db, "nope", "a@x.com", NOW);
    const added = (await addChore(db, { name: "z", intervalDays: "2", effort: "tiny" }, NOW)) as { ok: true; chore: Chore };
    await deleteChore(db, added.chore.id, "", NOW);
    expect(await getChore(db, added.chore.id)).toBeUndefined();
    expect(await restoreChore(db, added.chore.id)).toBe(true);
    expect(await getChore(db, added.chore.id)).toMatchObject({ name: "z" });
  });

  it("a chore deleted more than a week ago is purged with its logs", async () => {
    const db = getDb();
    const added = (await addChore(db, { name: "old", intervalDays: "2", effort: "tiny" }, NOW)) as { ok: true; chore: Chore };
    const id = added.chore.id;
    await markDone(db, id, "a@x.com", NOW);
    await deleteChore(db, id, "", NOW);
    await deleteChore(db, "other", "", NOW + 6 * DAY_MS);
    expect(await deletedChoreName(db, id)).toBe("old");
    await deleteChore(db, "other", "", NOW + 8 * DAY_MS);
    expect(await deletedChoreName(db, id)).toBeUndefined();
    expect(await restoreChore(db, id)).toBe(false);
    expect(await db.repo("chore-log").list({ where: [{ field: "choreId", op: "==", value: id }] })).toHaveLength(0);
  });

  it("room line shows no done counts", async () => {
    const db = getDb();
    const before = (await loadChores(db, NOW)).today;
    expect(choresText(before)).toBe("");
    for (const card of before.cards) await markDone(db, card.chore.id, "a@x.com", NOW);
    expect(choresText((await loadChores(db, NOW + 1000)).today)).toBe("");
  });
});

describe("once per day", () => {
  const DAY2 = NOW + DAY_MS;

  it("a second tap, or a second person, on the same day changes nothing", async () => {
    const db = getDb();
    const id = (await loadChores(db, NOW)).today.cards[0].chore.id;
    const first = (await markDone(db, id, "a@x.com", NOW))!;
    const again = await markDone(db, id, "b@x.com", NOW + 60_000);
    expect(again).toEqual({ logId: first.logId, previous: first.previous, by: "a@x.com" });
    // The other person's undo does not remove the first person's log; their own undo does.
    await undoDone(db, id, again!.logId, again!.previous, "b@x.com");
    expect(await db.repo<ChoreLog>("chore-log").list()).toHaveLength(1);
    expect((await getChore(db, id))?.lastDoneAt).toBe(NOW);
    await undoDone(db, id, again!.logId, again!.previous, "a@x.com");
    expect(await db.repo<ChoreLog>("chore-log").list()).toHaveLength(0);
    await markDone(db, id, "a@x.com", NOW);
    await markDone(db, id, "b@x.com", NOW + 60_000);
    expect(await db.repo<ChoreLog>("chore-log").list()).toHaveLength(1);
    expect((await getChore(db, id))?.lastDoneAt).toBe(NOW);
    // The next day it can be done again.
    expect((await markDone(db, id, "a@x.com", DAY2))!.logId).not.toBe(first.logId);
  });

  it("a past day takes a chore once", async () => {
    const db = getDb();
    const id = (await loadChores(db, NOW)).today.cards[0].chore.id;
    const day = dayOf(NOW - 2 * DAY_MS);
    const first = (await markDoneOn(db, id, day, "a@x.com", NOW))!;
    expect(await markDoneOn(db, id, day, "b@x.com", NOW)).toEqual({ logId: first.logId, previous: first.previous, by: "a@x.com" });
    expect(await db.repo<ChoreLog>("chore-log").list()).toHaveLength(1);
    expect(await markDoneOn(db, "nope", day, "a@x.com", NOW)).toBeUndefined();
  });

  it("an old log without previous reads as null", async () => {
    const db = getDb();
    const id = (await loadChores(db, NOW)).today.cards[0].chore.id;
    const old = await db.repo<ChoreLog>("chore-log").create({ choreId: id, doneAt: NOW, by: "a@x.com", card: false });
    expect(await markDone(db, id, "b@x.com", NOW + 1000)).toEqual({ logId: old.id, previous: null, by: "a@x.com" });
  });

  it("lists the chores done today (that still exist)", async () => {
    const db = getDb();
    const id = (await loadChores(db, NOW)).today.cards[0].chore.id;
    await markDone(db, id, "a@x.com", NOW);
    await db.repo<ChoreLog>("chore-log").create({ choreId: "gone", doneAt: NOW, by: "a@x.com", card: false });
    await db.repo<ChoreLog>("chore-log").create({ choreId: id, doneAt: NOW - 3 * DAY_MS, by: "a@x.com", card: false });
    expect(await doneToday(db, NOW + 1000)).toEqual([id]);
    const other = (await loadChores(db, NOW)).chores.find((c) => c.id !== id)!;
    await db.repo<ChoreLog>("chore-log").create({ choreId: other.id, doneAt: NOW + 500, by: "b@x.com", card: false });
    expect(await doneToday(db, NOW + 1000)).toEqual([id, other.id]);
    expect(await doneToday(db, DAY2 + DAY_MS)).toEqual([]);
  });

  it("the week dots only count chores that still exist", async () => {
    const db = getDb();
    const [a, b] = (await loadChores(db, NOW)).today.cards.map((c) => c.chore);
    await markDone(db, a.id, "a@x.com", NOW);
    await markDone(db, b.id, "a@x.com", NOW);
    await db.repo<ChoreLog>("chore-log").create({ choreId: "meal:x:y", doneAt: NOW, by: "a@x.com", card: true });
    expect((await loadChores(db, NOW + 1000)).dots.some((d) => d.filled)).toBe(true);
    await deleteChore(db, a.id);
    await deleteChore(db, b.id);
    const after = await loadChores(db, NOW + 2000);
    expect(after.dots.some((d) => d.filled)).toBe(false);
  });

  it("undoing a log removes the expenses it created", async () => {
    const db = getDb();
    const id = (await loadChores(db, NOW)).today.cards[0].chore.id;
    const exp = await db.repo<{ id: string; amount: number }>("expenses").create({ amount: 100 });
    const done = (await markDone(db, id, "a@x.com", NOW))!;
    await linkExpenses(db, done.logId, []);
    await linkExpenses(db, done.logId, [exp.id]);
    expect(await undoLog(db, done.logId, "a@x.com")).toBe(true);
    expect(await db.repo("expenses").get(exp.id)).toBeUndefined();
  });
});

describe("a missing interval", () => {
  it("asks to pick one; the number message is for a bad number", () => {
    const base = { name: "x", effort: "small", minutes: "" };
    expect(validateChore({ ...base, intervalDays: "" })).toEqual({ ok: false, errors: { intervalDays: INTERVAL_MISSING } });
    expect(validateChore({ ...base })).toEqual({ ok: false, errors: { intervalDays: INTERVAL_MISSING } });
    expect(validateChore({ ...base, intervalDays: "0" })).toEqual({ ok: false, errors: { intervalDays: CHORE_ERRORS.intervalDays } });
  });
});

describe("last done on a new chore", () => {
  const input = { name: "תנור", intervalDays: "30", effort: "small", minutes: "" };
  const logs = () => getDb().repo<{ id: string; choreId: string }>("chore-log").list();

  it("parseLastDone: known values pass, anything else is מזמן", () => {
    const table: [unknown, string][] = [["today", "today"], ["week", "week"], ["never", "never"], ["", "never"], ["x", "never"], [null, "never"], [undefined, "never"], [7, "never"]];
    for (const [v, want] of table) expect(parseLastDone(v)).toBe(want);
  });

  it("מזמן: never done, no log", async () => {
    const r = (await addChore(getDb(), input, NOW, "a", "never")) as { ok: true; chore: Chore };
    expect(r.chore.lastDoneAt).toBeNull();
    expect((await logs()).filter((l) => l.choreId === r.chore.id)).toHaveLength(0);
  });

  it("היום: done now, with a log line", async () => {
    const r = (await addChore(getDb(), input, NOW, "a", "today")) as { ok: true; chore: Chore };
    expect(r.chore.lastDoneAt).toBe(NOW);
    expect((await logs()).filter((l) => l.choreId === r.chore.id)).toHaveLength(1);
  });

  it("לפני שבוע: seven days ago, no log", async () => {
    const r = (await addChore(getDb(), input, NOW, "a", "week")) as { ok: true; chore: Chore };
    expect(r.chore.lastDoneAt).toBe(NOW - 7 * 86_400_000);
    expect((await logs()).filter((l) => l.choreId === r.chore.id)).toHaveLength(0);
  });

  it("a bad chore writes no log", async () => {
    const before = (await logs()).length;
    expect(await addChore(getDb(), { name: "" }, NOW, "a", "today")).toMatchObject({ ok: false });
    expect((await logs()).length).toBe(before);
  });
});
