import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, cycleState, toggleNeedNow } from "./inventory";
import { logOutUse, type Use } from "./inventory-usage";

const good = { name: "אורז", place: "מזווה", category: "יבשים (אורז, פסטה, קטניות)", amount: "5" };
const uses = () => getDb().repo<Use>("inventory-uses").list();

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("logOutUse surprise flag", () => {
  it("is stored only when set", async () => {
    const now = new Date("2026-12-01T08:00:00Z");
    await logOutUse(getDb(), "a", now, true);
    await logOutUse(getDb(), "b", now);
    const all = await uses();
    expect(all.find((u) => u.itemId === "a")?.surprise).toBe(true);
    expect(all.find((u) => u.itemId === "b")).not.toHaveProperty("surprise");
  });
});

describe("נגמר on an item that was not on the list", () => {
  it("counted item in stock is a surprise; one already low is not", async () => {
    const db = getDb();
    const stocked = await addItem(db, good);
    await toggleNeedNow(db, stocked.ok ? stocked.item.id : "");
    expect(await uses()).toMatchObject([{ kind: "out", surprise: true }]);
    const low = await addItem(db, { ...good, name: "פסטה", amount: "0" });
    await toggleNeedNow(db, low.ok ? low.item.id : "");
    const all = await uses();
    expect(all).toHaveLength(2);
    expect(all.filter((u) => u.surprise)).toHaveLength(1);
  });

  it("an item on the list by hand is not a surprise again after undo and redo of a low item", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, amount: "0" });
    const id = a.ok ? a.item.id : "";
    await toggleNeedNow(db, id); // on
    await toggleNeedNow(db, id); // undo: removes the out use
    expect(await uses()).toHaveLength(0);
  });

  it("not counted item in stock is a surprise", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "סוכר", counted: "no" });
    await toggleNeedNow(db, a.ok ? a.item.id : "");
    expect(await uses()).toMatchObject([{ surprise: true }]);
  });

  it("not counted item that went through נגמר בקרוב first is not a surprise", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "מלח", counted: "no" });
    const id = a.ok ? a.item.id : "";
    await cycleState(db, id); // soon
    await cycleState(db, id); // out
    const all = await uses();
    expect(all).toHaveLength(1);
    expect(all[0].surprise).toBeUndefined();
  });
});
