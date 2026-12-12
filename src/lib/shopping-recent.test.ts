import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import {
  addToShopping,
  BOUGHT,
  finishShopping,
  loadRecentChips,
  ONE_OFFS,
  recentChips,
  recordBought,
  setLineChecked,
  type Bought,
  type Line,
  type OneOff,
  type Section,
} from "./shopping";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

describe("recently bought chips (#482)", () => {
  const now = new Date("2026-12-05T10:00:00Z");
  const day = (n: number) => new Date(now.getTime() - n * 24 * 60 * 60 * 1000).toISOString();
  const rec = (name: string, n: number): Bought => ({ id: name, name, boughtAt: day(n) });
  const line = (name: string, checked: boolean): Line => ({ key: `o:${name}`, name, qty: "", note: "", addedBy: "", checked });
  const sec = (names: string[], checked = false): Section[] => [
    { storeId: "", title: "בלי חנות", groups: [{ title: "g", project: false, lines: names.map((n) => line(n, checked)) }] },
  ];

  it("newest first, hides old ones and ones on the list, ticked ones too (#769)", () => {
    const all = [rec("לחם", 3), rec("חלב", 1), rec("ישן", 40), rec("ביצים", 2), rec("אורז", 1)];
    expect(recentChips(all, sec([" ביצים "]), now)).toEqual(["אורז", "חלב", "לחם"]);
    expect(recentChips(all, sec(["ביצים"], true), now)).not.toContain("ביצים");
    expect(recentChips(all, [], now)).not.toContain("ישן");
  });

  it("shows at most 12", () => {
    const many = Array.from({ length: 15 }, (_, i) => rec(`פריט${i}`, 1));
    expect(recentChips(many, [], now)).toHaveLength(12);
  });

  it("recordBought keeps one record per name, refreshes the date, drops old ones", async () => {
    const db = getDb();
    await db.repo<Bought>(BOUGHT).create({ name: "ישן", boughtAt: day(40) });
    await recordBought(db, ["חלב", " חלב  ", "", "לחם"], new Date(day(2)));
    await recordBought(db, ["חלב"], now);
    const rows = await db.repo<Bought>(BOUGHT).list();
    expect(rows.map((r) => r.name).sort()).toEqual(["חלב", "לחם"]);
    expect(rows.find((r) => r.name === "חלב")!.boughtAt).toBe(now.toISOString());
    expect(await loadRecentChips(db, sec(["לחם"]), now)).toEqual(["חלב"]);
  });

  it("finishing shopping records what was bought", async () => {
    const db = getDb();
    await addToShopping(db, "מתנה", "");
    const [one] = await db.repo<OneOff>(ONE_OFFS).list();
    await setLineChecked(db, `o:${one.id}`, true);
    await finishShopping(db, { storeId: "", amount: "", paidBy: "a@x.com" }, now);
    expect(await loadRecentChips(db, [], now)).toEqual(["מתנה"]);
  });
});
