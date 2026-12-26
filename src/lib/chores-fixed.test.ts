import { beforeEach, describe, expect, it } from "vitest";
import {
  addChore,
  choreSub,
  DAY_MS,
  deleteChore,
  ensureOrderChore,
  getChore,
  isDue,
  isFixed,
  missedDay,
  missedText,
  loadChores,
  ORDER_ID,
  ORDER_NAME,
  ORDER_WEEKDAY,
  orderChoreMissing,
  pickToday,
  restoreOrderChore,
  rowOf,
  seedChores,
  updateChore,
  validateChore,
  wear,
  type Chore,
  type ChoreLog,
} from "./chores";
import { getDb, resetDb } from "@/lib/db";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-02 12:00 in Jerusalem. Monday before it is 2026-11-30.
const NOW = Date.parse("2026-12-02T10:00:00Z");
const MONDAY = Date.parse("2026-11-30T10:00:00Z");

const chore = (id: string, o: Partial<Chore> = {}): Chore => ({
  id,
  name: id,
  intervalDays: 7,
  lastDoneAt: NOW - 7 * DAY_MS,
  effort: "small",
  minutes: null,
  weekday: null,
  createdAt: 0,
  ...o,
});
const fixed = (id: string, weekday: number, o: Partial<Chore> = {}) => chore(id, { weekday, lastDoneAt: null, ...o });
const log = (choreId: string, doneAt: number): ChoreLog => ({ id: `${choreId}-${doneAt}`, choreId, doneAt, by: "a@x.com", card: true });

describe("fixed-day chores", () => {
  it("do not wear, and say which day", () => {
    expect(isFixed(fixed("a", 1))).toBe(true);
    expect(isFixed(chore("b"))).toBe(false);
    expect(wear(fixed("a", 1), NOW)).toBe(0);
    expect(isDue(fixed("a", 1), NOW)).toBe(false);
    expect(choreSub(fixed("a", 1, { minutes: 5 }))).toBe("כל יום שני · 5 דק׳");
    expect(rowOf(fixed("a", 1), NOW)).toMatchObject({ tone: "fresh", fixed: true });
  });

  it("is a card on its day, ahead of the worn ones, and not on other days", () => {
    const worn = ["a", "b", "c"].map((id) => chore(id, { lastDoneAt: NOW - 30 * DAY_MS }));
    const order = fixed("order", 1);
    const monday = pickToday([...worn, order], [], MONDAY);
    expect(monday.cards.map((c) => c.chore.id)).toEqual(["order", "a", "b"]);
    expect(monday.more).toBe(1);
    const wednesday = pickToday([...worn, order], [], NOW);
    // Not done on Monday: it stays a card on Wednesday, saying which day it was.
    expect(wednesday.cards.find((c) => c.chore.id === "order")?.missed).toBe(1);
  });

  it("stays checked when done, moves to next week when missed, and is never a bonus", () => {
    const order = fixed("order", 1);
    const done = pickToday([order, chore("x")], [log("order", MONDAY)], MONDAY);
    expect(done.cards).toEqual([{ chore: order, done: true }]);
    expect(done.bonus?.id).toBe("x");
    // Missed on Monday: still a card on Tuesday, and a plain card again on the next Monday.
    expect(pickToday([order], [], MONDAY + DAY_MS).cards).toHaveLength(1);
    expect(pickToday([order], [], MONDAY + 7 * DAY_MS).cards).toHaveLength(1);
    expect(pickToday([order, fixed("y", 2)], [log("order", MONDAY)], MONDAY).bonus).toBeUndefined();
  });

  it("a missed fixed day stays a card after today's fixed ones, saying which day it was", () => {
    const order = fixed("order", 1);
    const today = pickToday([chore("w", { lastDoneAt: NOW - 30 * DAY_MS }), order, fixed("wed", 3)], [], NOW);
    expect(today.cards.map((c) => [c.chore.id, c.missed])).toEqual([["wed", undefined], ["order", 1], ["w", undefined]]);
    expect(missedText(1)).toBe("היה ביום שני");
  });

  it("is not missed when done on or after its day, skipped since, added later, or not fixed", () => {
    const at = (o: Partial<Chore>) => pickToday([fixed("o", 1, o)], [], NOW).cards.length;
    expect(at({})).toBe(1);
    expect(at({ lastDoneAt: MONDAY })).toBe(0);
    expect(at({ lastDoneAt: MONDAY - DAY_MS })).toBe(1);
    expect(at({ skippedOn: "2026-12-01" })).toBe(0);
    expect(at({ skippedOn: "2026-11-30" })).toBe(0);
    expect(at({ skippedOn: "2026-11-29" })).toBe(1);
    expect(at({ createdAt: NOW })).toBe(0);
    expect(at({ createdAt: MONDAY })).toBe(1);
    expect(missedDay(fixed("o", 2), "2026-12-02")).toBe("2026-12-01");
    expect(missedDay(fixed("o", 3, { lastDoneAt: MONDAY }), "2026-12-02")).toBeNull();
    expect(missedDay(chore("n"), "2026-12-02")).toBeNull();
  });

  it("is dropped by לא היום until its next day, and is a done card once ticked today", () => {
    const o = fixed("o", 1);
    expect(pickToday([{ ...o, skippedOn: "2026-12-02" }], [], NOW).cards).toHaveLength(0);
    expect(pickToday([{ ...o, skippedOn: "2026-12-02" }], [], NOW + DAY_MS).cards).toHaveLength(0);
    expect(pickToday([o], [log("o", NOW)], NOW).cards.map((c) => [c.done, c.missed])).toEqual([[true, undefined]]);
    expect(pickToday([{ ...o, skippedOn: "2026-12-02" }], [], MONDAY + 7 * DAY_MS).cards).toHaveLength(1);
  });

  it("keeps its place when three other cards are already done", () => {
    const three = ["a", "b", "c"].map((id) => chore(id));
    const today = pickToday([...three, fixed("order", 1)], three.map((c) => log(c.id, MONDAY)), MONDAY);
    expect(today.cards.map((c) => [c.chore.id, c.done])).toEqual([["order", false], ["a", true], ["b", true]]);
  });

  it("stays on screen once done, even when three others were done too", () => {
    const others = ["a", "b", "c"].map((id) => chore(id));
    const today = pickToday([...others, fixed("order", 1)], [...others, fixed("order", 1)].map((c) => log(c.id, MONDAY)), MONDAY);
    expect(today.cards.map((c) => c.chore.id)).toEqual(["order", "a", "b"]);
  });

  it("stops at three cards", () => {
    const four = [1, 2, 3, 4].map((i) => fixed(`f${i}`, 1));
    expect(pickToday(four, [], MONDAY).cards).toHaveLength(3);
  });

  it("validates the weekday only when sent", () => {
    const base = { name: "x", intervalDays: "7", effort: "small", minutes: "" };
    expect(validateChore({ ...base, weekday: "2" })).toMatchObject({ ok: true, value: { weekday: 2 } });
    expect(validateChore(base)).toEqual({ ok: true, value: { name: "x", intervalDays: 7, effort: "small", minutes: null } });
    for (const weekday of ["", "6", "x", "9"]) {
      expect(validateChore({ ...base, weekday })).toMatchObject({ ok: false, errors: { weekday: expect.any(String) } });
    }
  });

  it("the order chore is added once, on Monday, also for old homes, and stays deleted", async () => {
    const db = getDb();
    await seedChores(db, NOW);
    await ensureOrderChore(db, NOW);
    await ensureOrderChore(db, NOW);
    expect(await getChore(db, ORDER_ID)).toMatchObject({ name: ORDER_NAME, weekday: ORDER_WEEKDAY, kind: "order", lastDoneAt: null });
    expect((await loadChores(db, MONDAY)).today.cards[0].chore.id).toBe(ORDER_ID);
    await deleteChore(db, ORDER_ID);
    await loadChores(db, MONDAY);
    expect(await getChore(db, ORDER_ID)).toBeUndefined();
  });

  it("restoring brings the order chore back once, and does nothing when it is there", async () => {
    const db = getDb();
    await loadChores(db, MONDAY);
    expect(await orderChoreMissing(db)).toBe(false);
    expect(await restoreOrderChore(db, NOW)).toBe(false);
    await deleteChore(db, ORDER_ID);
    expect(await orderChoreMissing(db)).toBe(true);
    expect(await restoreOrderChore(db, NOW)).toBe(true);
    expect(await getChore(db, ORDER_ID)).toMatchObject({ name: ORDER_NAME, weekday: ORDER_WEEKDAY, kind: "order", lastDoneAt: null });
    expect(await restoreOrderChore(db, NOW)).toBe(false);
  });

  it("edit saves the weekday, and add accepts one", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const r = await updateChore(db, ORDER_ID, { name: ORDER_NAME, intervalDays: "7", effort: "small", minutes: "", weekday: "3" });
    expect(r).toMatchObject({ ok: true, chore: { weekday: 3 } });
    expect((await loadChores(db, NOW)).today.cards[0].chore.id).toBe(ORDER_ID);
    const added = await addChore(db, { name: "x", intervalDays: "2", effort: "tiny", weekday: "2" }, NOW);
    expect(added).toMatchObject({ ok: true, chore: { weekday: 2 } });
  });

  it("a new chore, fixed day or not, never says it was done", async () => {
    const db = getDb();
    for (const [i, weekday] of ["", "0,3"].entries()) {
      const added = await addChore(db, { name: `השקיית גינה ${i}`, intervalDays: "7", effort: "small", minutes: "", ...(weekday ? { weekday } : {}) }, NOW);
      if (!added.ok) throw new Error("not saved");
      expect(rowOf(added.chore, NOW).sub).toContain("עוד לא נעשה");
      expect(rowOf(added.chore, NOW).sub).not.toContain("נעשה היום");
    }
  });

  it("edit switches a chore between fixed day and every N days, both ways", async () => {
    const db = getDb();
    await loadChores(db, NOW);
    const base = { name: "זבל", intervalDays: "7", effort: "small", minutes: "" };
    const added = await addChore(db, base, NOW);
    const id = added.ok ? added.chore.id : "";
    expect(await updateChore(db, id, { ...base, weekday: "2" })).toMatchObject({ ok: true, chore: { weekday: 2 } });
    expect(await updateChore(db, id, base)).toMatchObject({ ok: true, chore: { weekday: null } });
    expect(isFixed((await getChore(db, id))!)).toBe(false);
    // The order chore can stop being fixed too.
    expect(await updateChore(db, ORDER_ID, { ...base, name: ORDER_NAME })).toMatchObject({ ok: true, chore: { weekday: null } });
  });
});
