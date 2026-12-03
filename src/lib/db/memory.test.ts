import { describe, expect, it } from "vitest";
import { repoContract } from "./contract";
import { createMemoryDb } from "./memory";
import { applyQuery } from "./query";

repoContract("memory", () => createMemoryDb());

describe("memory specifics", () => {
  it("update of a missing doc throws", async () => {
    await expect(createMemoryDb().repo("x").update("nope", {})).rejects.toThrow("Not found");
  });

  it("returns copies, not live objects", async () => {
    const repo = createMemoryDb().repo<{ id: string; n: number }>("x");
    const d = await repo.create({ n: 1 });
    d.n = 99;
    expect((await repo.get(d.id))?.n).toBe(1);
  });

  it("docs missing the where field do not match", () => {
    expect(applyQuery([{ id: "1" }], { where: [{ field: "n", op: "==", value: 1 }] })).toEqual([]);
  });

  it("sorting keeps equal values", () => {
    const docs = [
      { id: "1", n: 1 },
      { id: "2", n: 1 },
    ];
    expect(applyQuery(docs, { orderBy: { field: "n" } })).toHaveLength(2);
  });
});
