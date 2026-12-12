import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, setState } from "./inventory";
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
  it("not counted item in stock is a surprise", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "סוכר", counted: "no" });
    await setState(db, a.ok ? a.item.id : "", "out");
    expect(await uses()).toMatchObject([{ kind: "out", surprise: true }]);
  });

  it("leaving נגמר removes its use", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "סוכר", counted: "no" });
    const id = a.ok ? a.item.id : "";
    await setState(db, id, "out");
    await setState(db, id, "have");
    expect(await uses()).toHaveLength(0);
  });

  it("not counted item that went through נגמר בקרוב first is not a surprise", async () => {
    const db = getDb();
    const a = await addItem(db, { ...good, name: "מלח", counted: "no" });
    const id = a.ok ? a.item.id : "";
    await setState(db, id, "soon");
    await setState(db, id, "out");
    const all = await uses();
    expect(all).toHaveLength(1);
    expect(all[0].surprise).toBeUndefined();
  });
});
