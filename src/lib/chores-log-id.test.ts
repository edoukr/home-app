import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb, type Db, type Doc, type Repo } from "@/lib/db";
import { addChore, DAY_MS, logIdOf, logOnDay, markDone, markDoneOn, undoDone, undoLog, undoToday, type Chore, type ChoreLog } from "@/lib/chores";

// After the last day an old random-id log can exist, so no list fallback is used.
const NOW = Date.parse("2026-12-30T08:00:00Z");
const DAY = "2026-12-30";
const A = "a@x.com";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

async function chore(db: Db, name = "כלים"): Promise<Chore> {
  const r = await addChore(db, { name, intervalDays: "1", effort: "small" }, NOW - 5 * DAY_MS);
  if (!r.ok) throw new Error("not added");
  return r.chore;
}

/** Counts reads per call kind on the chore-log collection. */
function counting(real: Db) {
  const calls: Record<string, number> = {};
  const db: Db = {
    repo<T extends Doc>(name: string): Repo<T> {
      const repo = real.repo<T>(name);
      if (name !== "chore-log") return repo;
      return new Proxy(repo, {
        get(target, key, receiver) {
          const value = Reflect.get(target, key, receiver);
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            calls[String(key)] = (calls[String(key)] ?? 0) + 1;
            return value.apply(target, args);
          };
        },
      });
    },
  };
  return { db, calls };
}

describe("one log per chore per day, by fixed id", () => {
  it("names the log chore_day", () => {
    expect(logIdOf("abc", DAY)).toBe("abc_2026-12-30");
  });

  it("a tap writes the log under the fixed id and a second tap finds it", async () => {
    const db = getDb();
    const c = await chore(db);
    const first = await markDone(db, c.id, A, NOW, true);
    expect(first?.logId).toBe(logIdOf(c.id, DAY));
    expect(await db.repo<ChoreLog>("chore-log").get(first!.logId)).toMatchObject({ card: true, by: A });
    const second = await markDone(db, c.id, "b@x.com", NOW + 1000, false);
    expect(second).toMatchObject({ logId: first!.logId, by: A });
    expect((await db.repo<ChoreLog>("chore-log").list()).filter((l) => l.choreId === c.id)).toHaveLength(1);
  });

  it("two taps at once write one log and move the clock once", async () => {
    const db = getDb();
    const c = await chore(db);
    const [x, y] = await Promise.all([markDone(db, c.id, A, NOW, true), markDone(db, c.id, "b@x.com", NOW + 5, true)]);
    expect(x?.logId).toBe(y?.logId);
    expect((await db.repo<ChoreLog>("chore-log").list()).filter((l) => l.choreId === c.id)).toHaveLength(1);
  });

  it("a tap and an untick read no list of logs", async () => {
    const real = getDb();
    const c = await chore(real);
    const k = counting(real);
    await markDone(k.db, c.id, A, NOW, true);
    expect(k.calls.list).toBeUndefined();
    expect(await undoToday(k.db, c.id, NOW + 1000, A)).toBe(true);
    expect(k.calls.list).toBeUndefined();
    expect((await real.repo<Chore>("chores").get(c.id))?.lastDoneAt).toBe(c.lastDoneAt);
  });

  it("without the card flag it looks the card up", async () => {
    const db = getDb();
    const c = await chore(db);
    const r = await markDone(db, c.id, A, NOW);
    expect((await db.repo<ChoreLog>("chore-log").get(r!.logId))?.card).toBeTypeOf("boolean");
  });

  it("a missing chore records nothing", async () => {
    const db = getDb();
    expect(await markDone(db, "nope", A, NOW, true)).toBeUndefined();
    expect(await db.repo<ChoreLog>("chore-log").list()).toEqual([]);
  });

  it("a chore deleted between the read and the write does not break the tap", async () => {
    const real = getDb();
    const c = await chore(real);
    const db: Db = {
      repo<T extends Doc>(name: string): Repo<T> {
        const repo = real.repo<T>(name);
        if (name !== "chore-log") return repo;
        return { ...repo, insert: async (id, data) => (await real.repo<Chore>("chores").delete(c.id), repo.insert(id, data)) };
      },
    };
    expect(await markDone(db, c.id, A, NOW, true)).toMatchObject({ logId: logIdOf(c.id, DAY) });
  });

  it("done again after an untick on the same day works", async () => {
    const db = getDb();
    const c = await chore(db);
    await markDone(db, c.id, A, NOW, true);
    await undoToday(db, c.id, NOW, A);
    expect(await markDone(db, c.id, A, NOW + 1000, true)).toMatchObject({ logId: logIdOf(c.id, DAY) });
  });

  it("a forgotten day gets its own fixed log", async () => {
    const db = getDb();
    const c = await chore(db);
    const r = await markDoneOn(db, c.id, "2026-12-28", A, NOW);
    expect(r?.logId).toBe(logIdOf(c.id, "2026-12-28"));
    expect(await logOnDay(db, c.id, "2026-12-28")).toMatchObject({ choreId: c.id });
    expect(await logOnDay(db, c.id, "2026-12-27")).toBeUndefined();
  });

  it("an old random-id log of a day up to the cut-over is still found", async () => {
    const db = getDb();
    const c = await chore(db);
    const at = Date.parse("2026-12-18T09:00:00Z");
    const old = await db.repo<ChoreLog>("chore-log").create({ choreId: c.id, doneAt: at, by: A, card: false, previous: null });
    await db.repo<ChoreLog>("chore-log").create({ choreId: "other", doneAt: at, by: A, card: false, previous: null });
    expect((await logOnDay(db, c.id, "2026-12-18"))?.id).toBe(old.id);
    expect(await logOnDay(db, c.id, "2026-12-17")).toBeUndefined();
    expect(await markDoneOn(db, c.id, "2026-12-18", A, NOW)).toMatchObject({ logId: old.id });
  });

  it("a chore added as done today has the fixed log", async () => {
    const db = getDb();
    const r = await addChore(db, { name: "אבק", intervalDays: "3", effort: "small" }, NOW, A, "today");
    if (!r.ok) throw new Error("not added");
    expect(await db.repo<ChoreLog>("chore-log").get(logIdOf(r.chore.id, DAY))).toMatchObject({ previous: null });
  });
});

describe("putting the clock back", () => {
  it("goes to the time before when that day has its log (one get, no list)", async () => {
    const real = getDb();
    const c = await chore(real);
    await markDoneOn(real, c.id, "2026-12-28", A, NOW);
    const today = (await markDone(real, c.id, A, NOW, true))!;
    const k = counting(real);
    expect(await undoLog(k.db, today.logId, A)).toBe(true);
    expect(k.calls.list).toBeUndefined();
    expect((await real.repo<Chore>("chores").get(c.id))?.lastDoneAt).toBe(today.previous);
  });

  it("goes to null for the very first tap", async () => {
    const db = getDb();
    const r = await db.repo<Chore>("chores").create({ name: "x", intervalDays: 1, lastDoneAt: null, effort: "small", minutes: null, weekday: null, createdAt: 1 });
    const done = (await markDone(db, r.id, A, NOW, false))!;
    await undoLog(db, done.logId, A);
    expect((await db.repo<Chore>("chores").get(r.id))?.lastDoneAt).toBeNull();
  });

  it("a time whose log is gone is checked against the chore's logs (newest of them wins, as before)", async () => {
    const db = getDb();
    const c = await chore(db);
    await markDoneOn(db, c.id, "2026-12-27", A, NOW);
    const b = (await markDoneOn(db, c.id, "2026-12-28", A, NOW))!;
    const t = (await markDone(db, c.id, A, NOW, true))!;
    await undoLog(db, b.logId, A); // the middle one goes first
    await undoLog(db, t.logId, A);
    expect((await db.repo<Chore>("chores").get(c.id))?.lastDoneAt).toBe(t.previous);
  });

  it("an old log without `previous` falls back to the older logs", async () => {
    const db = getDb();
    const c = await chore(db);
    const older = await db.repo<ChoreLog>("chore-log").create({ choreId: c.id, doneAt: NOW - 3 * DAY_MS, by: A, card: false });
    const newer = await db.repo<ChoreLog>("chore-log").create({ choreId: c.id, doneAt: NOW, by: A, card: false });
    await db.repo<Chore>("chores").update(c.id, { lastDoneAt: NOW });
    await undoLog(db, newer.id, A);
    expect((await db.repo<Chore>("chores").get(c.id))?.lastDoneAt).toBe(older.doneAt);
  });

  it("a time that no log has stays as the clock (a chore added as done a week ago)", async () => {
    const db = getDb();
    const r = await addChore(db, { name: "מקרר", intervalDays: "30", effort: "small" }, NOW, A, "week");
    if (!r.ok) throw new Error("not added");
    const done = (await markDone(db, r.chore.id, A, NOW, false))!;
    await undoDone(db, r.chore.id, done.logId, done.previous, A);
    expect((await db.repo<Chore>("chores").get(r.chore.id))?.lastDoneAt).toBe(NOW - 7 * DAY_MS);
    const again = (await markDone(db, r.chore.id, A, NOW, false))!;
    await undoLog(db, again.logId, A);
    expect((await db.repo<Chore>("chores").get(r.chore.id))?.lastDoneAt).toBe(NOW - 7 * DAY_MS);
  });
});
