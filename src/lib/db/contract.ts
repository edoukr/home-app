import { beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./types";

type Item = { id: string; name: string; n: number; tag: string; note?: string | null };

/** Shared behaviour tests: every backend must pass these. */
export function repoContract(name: string, makeDb: () => Db) {
  describe(`${name} repo`, () => {
    let db: Db;
    const col = () => db.repo<Item>(`items-${name}`);

    beforeEach(async () => {
      db = makeDb();
      for (const item of await col().list()) await col().delete(item.id);
    });

    it("creates and gets", async () => {
      const created = await col().create({ name: "a", n: 1, tag: "x" });
      expect(created.id).toBeTruthy();
      expect(await col().get(created.id)).toEqual(created);
    });

    it("returns undefined for missing id", async () => {
      expect(await col().get("missing")).toBeUndefined();
    });

    it("updates and deletes", async () => {
      const { id } = await col().create({ name: "a", n: 1, tag: "x" });
      await col().update(id, { n: 5 });
      expect((await col().get(id))?.n).toBe(5);
      await col().delete(id);
      expect(await col().get(id)).toBeUndefined();
    });

    it("sets by id: creates, then replaces", async () => {
      await col().set("fixed", { name: "a", n: 1, tag: "x" });
      expect(await col().get("fixed")).toEqual({ id: "fixed", name: "a", n: 1, tag: "x" });
      await col().set("fixed", { name: "b", n: 2, tag: "y" });
      expect(await col().get("fixed")).toEqual({ id: "fixed", name: "b", n: 2, tag: "y" });
    });

    it("inserts by id once: a second insert changes nothing", async () => {
      expect(await col().insert("once", { name: "a", n: 1, tag: "x" })).toBe(true);
      expect(await col().insert("once", { name: "b", n: 2, tag: "y" })).toBe(false);
      expect(await col().get("once")).toEqual({ id: "once", name: "a", n: 1, tag: "x" });
      const both = await Promise.all([col().insert("race", { name: "a", n: 1, tag: "x" }), col().insert("race", { name: "b", n: 2, tag: "x" })]);
      expect(both.filter(Boolean)).toHaveLength(1);
    });

    it("mutates atomically: 10 parallel +1 add up to 10", async () => {
      const { id } = await col().create({ name: "a", n: 0, tag: "x" });
      const bump = () => col().mutate(id, (d) => ({ n: d.n + 1 }));
      await Promise.all(Array.from({ length: 10 }, bump));
      expect((await col().get(id))?.n).toBe(10);
    });

    it("mutate returns the new doc, skips on undefined, and ignores a missing doc", async () => {
      const { id } = await col().create({ name: "a", n: 1, tag: "x" });
      expect(await col().mutate(id, () => ({ n: 7 }))).toEqual({ id, name: "a", n: 7, tag: "x" });
      expect(await col().mutate(id, () => undefined)).toEqual({ id, name: "a", n: 7, tag: "x" });
      expect((await col().get(id))?.n).toBe(7);
      expect(await col().mutate("missing", () => ({ n: 1 }))).toBeUndefined();
    });

    it("clears a field with null (undefined would be dropped)", async () => {
      const { id } = await col().create({ name: "a", n: 1, tag: "x", note: "hi" });
      await col().mutate(id, () => ({ note: null }));
      expect((await col().get(id))?.note).toBeNull();
      await col().update(id, { note: "back" });
      await col().update(id, { note: null });
      expect((await col().get(id))?.note).toBeNull();
    });

    it("filters, orders and limits", async () => {
      await col().create({ name: "a", n: 1, tag: "x" });
      await col().create({ name: "b", n: 2, tag: "y" });
      await col().create({ name: "c", n: 3, tag: "x" });

      const xs = await col().list({ where: [{ field: "tag", op: "==", value: "x" }] });
      expect(xs.map((i) => i.name).sort()).toEqual(["a", "c"]);

      const desc = await col().list({ orderBy: { field: "n", direction: "desc" }, limit: 2 });
      expect(desc.map((i) => i.n)).toEqual([3, 2]);

      const asc = await col().list({ orderBy: { field: "n" } });
      expect(asc.map((i) => i.n)).toEqual([1, 2, 3]);

      const range = await col().list({
        where: [
          { field: "n", op: ">", value: 1 },
          { field: "n", op: "<=", value: 3 },
        ],
      });
      expect(range.map((i) => i.n).sort()).toEqual([2, 3]);

      const lt = await col().list({ where: [{ field: "n", op: "<", value: 2 }] });
      expect(lt.map((i) => i.n)).toEqual([1]);

      const gte = await col().list({ where: [{ field: "n", op: ">=", value: 3 }] });
      expect(gte.map((i) => i.n)).toEqual([3]);
    });
  });
}
