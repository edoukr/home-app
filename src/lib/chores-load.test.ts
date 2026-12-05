import { beforeEach, describe, expect, it } from "vitest";
import { dayOf, loadChores, loadDay, markDone } from "./chores";
import { getDb, resetDb } from "@/lib/db";
import type { Db, Doc, Repo } from "@/lib/db";
import { loadServiceDay, loadToday, openMealTasks } from "./meal-tasks";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

// Wednesday 2026-12-09, noon in Jerusalem.
const NOW = Date.parse("2026-12-09T10:00:00Z");

/** A Db that counts every call per collection and the list reads. */
function counting(real: Db) {
  const lists: Record<string, number> = {};
  const calls: Record<string, number> = {};
  const db: Db = {
    repo<T extends Doc>(name: string): Repo<T> {
      const repo = real.repo<T>(name);
      return new Proxy(repo, {
        get(target, key, receiver) {
          const value = Reflect.get(target, key, receiver);
          if (typeof value !== "function") return value;
          return (...args: unknown[]) => {
            calls[name] = (calls[name] ?? 0) + 1;
            if (key === "list") lists[name] = (lists[name] ?? 0) + 1;
            return value.apply(target, args);
          };
        },
      });
    },
  };
  return { db, lists, calls };
}

describe("loading the service screen", () => {
  it("lists the chores, the logs and the meals once each", async () => {
    await loadChores(getDb(), NOW); // seeds
    const c = counting(getDb());
    const { data, live } = await loadServiceDay(c.db, dayOf(NOW), NOW);
    expect(data.kind).toBe("today");
    expect(live?.today.cards.length).toBeGreaterThan(0);
    expect(c.lists).toEqual({ chores: 1, "chore-log": 1, meals: 1 });
  });

  it("gives the same screen as the separate loaders", async () => {
    const db = getDb();
    const first = (await loadChores(db, NOW)).today.cards[0].chore;
    await markDone(db, first.id, "a@x.com", NOW);
    const both = await loadServiceDay(db, dayOf(NOW), NOW);
    expect(both.data).toEqual(await loadDay(db, dayOf(NOW), NOW));
    expect(both.live).toEqual(await loadToday(db, NOW));
  });

  it("has no live part on a past day", async () => {
    const result = await loadServiceDay(getDb(), "2026-12-01", NOW);
    expect(result.data.kind).toBe("past");
    expect(result.live).toBeUndefined();
  });

  it("shows what is expected on a future day", async () => {
    const db = getDb();
    const result = await loadServiceDay(db, "2026-12-20", NOW);
    expect(result.data.kind).toBe("future");
    expect(result.live).toBeUndefined();
    expect(result.data).toEqual(await loadDay(db, "2026-12-20", NOW, await openMealTasks(db)));
  });

  it("seeds on the first open", async () => {
    const first = await loadServiceDay(getDb(), dayOf(NOW), NOW);
    expect(first.live?.chores.length).toBeGreaterThan(0);
  });
});

describe("a done tap", () => {
  it("does not read the seed flags and lists the chores once", async () => {
    const db = getDb();
    const first = (await loadChores(db, NOW)).today.cards[0].chore;
    const c = counting(db);
    const done = await markDone(c.db, first.id, "a@x.com", NOW);
    expect(done).toBeDefined();
    expect(c.lists.chores).toBe(1);
    expect(c.calls["chore-meta"]).toBeUndefined();
  });
});
