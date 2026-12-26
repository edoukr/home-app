import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  daysLeft,
  daysLeftText,
  deleteUses,
  loadRates,
  loadItemRate,
  logOutUse,
  logUse,
  removeOutUse,
  ratesFor,
  rateText,
  unitsPerDay,
  runsOutSoon,
  DEFAULT_SOON_DAYS,
  listUses,
  weeklyRateText,
  type Use,
} from "./inventory-usage";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const now = new Date("2026-12-04T08:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();

describe("ratesFor", () => {
  it("has no rate without uses or with one use", () => {
    expect(ratesFor([], now)).toEqual({});
    expect(ratesFor([{ itemId: "a", at: ago(5) }], now)).toEqual({});
  });
  it("is uses divided by days since the first use", () => {
    const uses = [10, 6, 2, 0].map((d) => ({ itemId: "a", at: ago(d) }));
    expect(ratesFor(uses, now)).toEqual({ a: 0.4 });
  });
  it("has no rate while the first and last use are less than a day apart", () => {
    expect(ratesFor([0.1, 0.05].map((d) => ({ itemId: "a", at: ago(d) })), now)).toEqual({});
    expect(ratesFor([0.9, 0].map((d) => ({ itemId: "a", at: ago(d) })), now)).toEqual({});
  });
  it("has a rate once the uses are a day apart", () => {
    expect(ratesFor([1.5, 0.1].map((d) => ({ itemId: "a", at: ago(d) })), now).a).toBeCloseTo(2 / 1.5);
    expect(ratesFor([1, 0].map((d) => ({ itemId: "a", at: ago(d) })), now)).toEqual({ a: 2 });
  });
  it("ignores uses older than 60 days and from the future", () => {
    const uses = [
      { itemId: "a", at: ago(90) },
      { itemId: "a", at: ago(61) },
      { itemId: "a", at: ago(2) },
      { itemId: "a", at: ago(-1) },
      { itemId: "b", at: ago(4) },
      { itemId: "b", at: ago(0) },
    ];
    expect(ratesFor(uses, now)).toEqual({ b: 0.5 });
  });
});

describe("daysLeft / runsOutSoon", () => {
  it("divides amount by rate", () => {
    expect(daysLeft({ amount: 6 }, 2)).toBe(3);
    expect(daysLeft({ amount: 0 }, 2)).toBe(0);
  });
  it("one use is one step of the unit", () => {
    expect(daysLeft({ amount: 600, unit: "גרם" }, 2)).toBe(3);
    expect(daysLeft({ amount: 6, unit: "ק״ג" }, 2)).toBe(3);
    expect(runsOutSoon({ amount: 700, unit: "מ״ל" }, 2)).toBe(false);
    expect(unitsPerDay(undefined, 2)).toBe(2);
  });
  it("needs a rate", () => {
    expect(DEFAULT_SOON_DAYS).toBe(3);
    expect(runsOutSoon({ amount: 7 }, 2, 4)).toBe(true);
    expect(runsOutSoon({ amount: 6 }, 2, 1)).toBe(false);
    expect(runsOutSoon({ amount: 0 }, undefined)).toBe(false);
    expect(runsOutSoon({ amount: 6 }, 2)).toBe(true);
    expect(runsOutSoon({ amount: 7 }, 2)).toBe(false);
    expect(runsOutSoon({ amount: 0 }, 2)).toBe(true);
  });
});

describe("texts", () => {
  it("daysLeftText", () => {
    expect(daysLeftText(0)).toBe("נגמר היום");
    expect(daysLeftText(0.4)).toBe("נגמר היום");
    expect(daysLeftText(1)).toBe("ייגמר מחר");
    expect(daysLeftText(2.4)).toBe("ייגמר בעוד ~2 ימים");
  });
  it("rateText", () => {
    expect(rateText(undefined)).toBe("עוד לומדים כמה מהר זה נגמר");
    expect(rateText(0.4)).toBe("קצב: ~0.4 ביום / ~2.8 בשבוע");
    expect(rateText(3)).toBe("קצב: ~3 ביום / ~21 בשבוע");
    expect(rateText(0.5, "ק״ג")).toBe("קצב: ~0.5 ק״ג ביום / ~3.5 ק״ג בשבוע");
    expect(rateText(0.5, "גרם")).toBe("קצב: ~50 גרם ביום / ~350 גרם בשבוע");
  });
});

describe("storage", () => {
  it("logs uses, loads rates and deletes per item", async () => {
    const db = getDb();
    await logUse(db, "a", new Date(ago(4)));
    await logUse(db, "a", now);
    await logUse(db, "b", now);
    await logUse(db, "a", new Date(ago(80)));
    expect(await loadRates(db, now)).toEqual({ a: 0.5 });
    await deleteUses(db, "a");
    expect(await loadRates(db, now)).toEqual({});
    expect(await db.repo<Use>("inventory-uses").list()).toHaveLength(1);
  });
  it("removeOutUse drops the latest נגמר use only", async () => {
    const db = getDb();
    await logOutUse(db, "a", new Date(ago(4)));
    await logOutUse(db, "a", new Date(ago(2)));
    await logUse(db, "a", now);
    await logOutUse(db, "b", now);
    await removeOutUse(db, "a");
    const left = (await db.repo<Use>("inventory-uses").list()).filter((u) => u.itemId === "a");
    expect(left.map((u) => [u.kind, u.at])).toEqual(expect.arrayContaining([["out", new Date(ago(4)).toISOString()]]));
    expect(left).toHaveLength(2);
    await removeOutUse(db, "none");
    expect(await db.repo<Use>("inventory-uses").list()).toHaveLength(3);
  });
  it("logOutUse defaults to now", async () => {
    await logOutUse(getDb(), "a");
    expect(await getDb().repo<Use>("inventory-uses").list()).toMatchObject([{ itemId: "a", kind: "out" }]);
  });
  it("logUse defaults to now", async () => {
    await logUse(getDb(), "a");
    expect(await getDb().repo<Use>("inventory-uses").list()).toHaveLength(1);
  });
});

describe("settings helpers", () => {
  it("ratesFor and loadRates take a window", async () => {
    const uses = [20, 10].map((d) => ({ itemId: "a", at: ago(d) }));
    expect(ratesFor(uses, now, 14)).toEqual({});
    expect(ratesFor(uses, now, 30)).toEqual({ a: 0.1 });
    const db = getDb();
    for (const d of [20, 10]) await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(d) });
    expect(await loadRates(db, now, 14)).toEqual({});
    expect(await loadRates(db, now, 30)).toEqual({ a: 0.1 });
  });
  it("loadItemRate reads one item", async () => {
    const db = getDb();
    for (const d of [20, 10]) await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(d) });
    await db.repo<Use>("inventory-uses").create({ itemId: "b", at: ago(1) });
    expect(await loadItemRate(db, "a", now, 30)).toBe(0.1);
    expect(await loadItemRate(db, "a", now, 14)).toBeUndefined();
    expect(await loadItemRate(db, "b", now, 30)).toBeUndefined();
    await logUse(db, "c", new Date(Date.now() - 3 * 86_400_000));
    await logUse(db, "c");
    expect(await loadItemRate(db, "c")).toBeGreaterThan(0);
    await logUse(db, "d");
    await logUse(db, "d");
    expect(await loadItemRate(db, "d")).toBeUndefined();
  });
  it("listUses is newest first and per item", async () => {
    const db = getDb();
    await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(5) });
    await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(1) });
    await db.repo<Use>("inventory-uses").create({ itemId: "b", at: ago(2) });
    expect((await listUses(db, "a")).map((u) => u.at)).toEqual([ago(1), ago(5)]);
  });
  it("listUses breaks ties by id", async () => {
    const db = getDb();
    await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(1) });
    await db.repo<Use>("inventory-uses").create({ itemId: "a", at: ago(1) });
    const ids = (await listUses(db, "a")).map((u) => u.id);
    expect(ids).toEqual([...ids].sort().reverse());
  });
  it("weeklyRateText", () => {
    expect(weeklyRateText(1 / 7, "ליטר")).toBe("~1 ליטר בשבוע");
    expect(weeklyRateText(0.4)).toBe("~2.8 בשבוע");
  });
});
