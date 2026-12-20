import { beforeEach, describe, expect, it } from "vitest";
import { getDb, resetDb } from "@/lib/db";
import { addItem, listItems, setAmount, setOnList, type Item } from "@/lib/inventory";
import type { Use } from "@/lib/inventory-usage";
import { saveSettings } from "@/lib/settings";
import {
  learnedTable,
  usageLine,
  loadItemHistory,
  loadSettingsPage,
  LOCAL_VERSION,
  useTimeText,
  usesText,
  versionText,
} from "./settings-info";

beforeEach(() => {
  process.env.DATA_BACKEND = "memory";
  resetDb();
});

const now = new Date("2026-12-04T08:00:00Z");
const ago = (days: number) => new Date(now.getTime() - days * 86_400_000).toISOString();
const item = (id: string, o: Partial<Item> = {}): Item => ({
  id,
  name: id,
  place: "מזווה",
  category: "אחר",
  amount: 4,
  unit: "יח׳",
  want: 1,
  min: o.min ?? o.want ?? 1,
  offList: false,
  counted: true,
  state: "have",
  needNow: false,
  hiddenUntil: null,
  store: "",
  storeId: "",
  price: null,
  note: "",
  checked: false,
  addedBy: "",
  createdAt: "2026-01-01T00:00:00Z",
  ...o,
});
const settings = { soonDays: 3, windowDays: 60 };

describe("texts", () => {
  it("usesText / learningText", () => {
    expect(usesText(1)).toBe("שימוש אחד");
    expect(usesText(0)).toBe("0 שימושים");
    expect(usageLine("היום", 1)).toBe("שימוש אחרון: היום · שימוש אחד");
    expect(usageLine("היום", 3)).toBe("שימוש אחרון: היום · 3 שימושים");
    expect(usageLine("", 0)).toBe("עוד לא היה שימוש");
    expect(usageLine("", 2)).toBe("2 שימושים");
  });
  it("useTimeText is Jerusalem time, 24h", () => {
    expect(useTimeText("2026-12-04T08:05:00Z", new Date("2026-12-20T08:00:00Z"))).toBe("04/12/2026 · 10:05");
    expect(useTimeText("2026-12-04T22:30:00Z", new Date("2026-12-20T08:00:00Z"))).toBe("05/12/2026 · 00:30");
    expect(typeof useTimeText("2026-12-04T22:30:00Z")).toBe("string");
  });
  it.each([
    ["2026-12-20T10:50:00Z", "היום · 12:50"],
    ["2026-12-19T07:10:00Z", "אתמול · 09:10"],
    ["2026-12-18T16:30:00Z", "יום ו׳ · 18:30"],
    ["2026-12-16T16:30:00Z", "יום ד׳ · 18:30"],
    ["2026-12-15T08:00:00Z", "יום ג׳ · 10:00"],
    ["2026-12-14T08:00:00Z", "יום ב׳ · 10:00"],
    ["2026-12-13T08:00:00Z", "13/12/2026 · 10:00"],
    ["2026-12-19T22:30:00Z", "היום · 00:30"],
  ])("useTimeText words %s", (at, text) => {
    expect(useTimeText(at, new Date("2026-12-20T11:00:00Z"))).toBe(text);
  });
  it("versionText", () => {
    expect(versionText({ K_REVISION: "home-app-00042-abc" })).toBe("home-app-00042-abc");
    expect(versionText({})).toBe(LOCAL_VERSION);
    expect(versionText()).toBeTypeOf("string");
  });
});

describe("learnedTable", () => {
  it("sorts known items by days left and lists learning items after", () => {
    const items = [
      item("slow", { amount: 10 }),
      item("fast", { amount: 2 }),
      item("one", { name: "א" }),
      item("none", { name: "ב" }),
      item("old", { name: "ג" }),
      item("future", { name: "ד" }),
    ];
    const uses = [
      ...[8, 6, 4, 2].map((d) => ({ itemId: "slow", at: ago(d) })),
      ...[8, 6, 4, 2].map((d) => ({ itemId: "fast", at: ago(d) })),
      { itemId: "one", at: ago(1) },
      { itemId: "old", at: ago(100) },
      { itemId: "future", at: ago(-1) },
    ];
    const { known, learning } = learnedTable(items, uses, settings, now);
    expect(known.map((r) => r.id)).toEqual(["fast", "slow"]);
    expect(known[0]).toMatchObject({ uses: 4, rate: "~3.5 בשבוע", lastUse: "04/12/2026".replace("04", "02") });
    expect(known[0].daysLeft).toMatch(/^ייגמר בעוד/);
    expect(learning.map((r) => r.id)).toEqual(["one", "none", "old", "future"]);
    expect(learning[0]).toMatchObject({ rate: "", usage: "שימוש אחרון: אתמול · שימוש אחד", daysLeft: "", lastUse: "אתמול", uses: 1 });
    expect(learning[1]).toMatchObject({ rate: "", usage: "עוד לא היה שימוש", lastUse: "" });
    expect(learning[2]).toMatchObject({ uses: 0, lastUse: "26/08/2026" });
  });
  it("breaks ties by name then id and shows היום", () => {
    const items = [item("b", { name: "ב" }), item("a", { name: "א" }), item("c", { name: "א" })];
    const uses = ["a", "b", "c"].flatMap((id) => [3, 0].map((d) => ({ itemId: id, at: ago(d) })));
    const { known } = learnedTable(items, uses, settings, now);
    expect(known.map((r) => r.id)).toEqual(["a", "c", "b"]);
    expect(known[0].lastUse).toBe("היום");
  });
  it("uses the window from settings", () => {
    const uses = [20, 10].map((d) => ({ itemId: "a", at: ago(d) }));
    expect(learnedTable([item("a")], uses, { soonDays: 3, windowDays: 14 }, now).known).toHaveLength(0);
    expect(learnedTable([item("a")], uses, { soonDays: 3, windowDays: 30 }, now).known).toHaveLength(1);
  });
});

describe("loadItemHistory", () => {
  it("is undefined for an unknown item", async () => {
    expect(await loadItemHistory(getDb(), "nope")).toBeUndefined();
  });
  it("lists uses newest first", async () => {
    const db = getDb();
    const added = await addItem(db, { name: "חלב", place: "מקרר", category: "מוצרי חלב וביצים", amount: "3" });
    if (!added.ok) throw new Error("add failed");
    const repo = db.repo<Use>("inventory-uses");
    await repo.create({ itemId: added.item.id, at: "2026-12-03T08:00:00Z" });
    await repo.create({ itemId: added.item.id, at: "2026-12-04T08:05:00Z" });
    expect(await loadItemHistory(db, added.item.id)).toEqual({
      name: "חלב",
      uses: [
        { id: expect.any(String), text: "04/12/2026 · 10:05" },
        { id: expect.any(String), text: "03/12/2026 · 10:00" },
      ],
    });
  });
});

describe("loadSettingsPage", () => {
  it("collects settings, table and counts", async () => {
    const db = getDb();
    const add = async (name: string, amount: string) => {
      const r = await addItem(db, { name, place: "מזווה", category: "אחר", amount, want: "1" });
      if (!r.ok) throw new Error("add failed");
      return r.item;
    };
    const rice = await add("אורז", "2");
    await add("מלח", "5");
    const old = await add("סוכר", "5");
    const repo = db.repo<Use>("inventory-uses");
    for (const d of [4, 2, 0]) await repo.create({ itemId: rice.id, at: ago(d) });
    await repo.create({ itemId: old.id, at: ago(100) });
    await repo.create({ itemId: old.id, at: ago(120) });
    await setOnList(db, rice.id, true);
    await saveSettings(db, { soonDays: "5", windowDays: "90" });

    const data = await loadSettingsPage(db, now);
    expect(data.settings).toEqual({ soonDays: 5, windowDays: 90 });
    expect(data.learned.known.map((r) => r.name)).toEqual(["אורז"]);
    expect(data.learned.learning.map((r) => r.name)).toEqual(["מלח", "סוכר"]);
    expect(data.learned.learning[1].lastUse).toBe("26/08/2026");
    expect(data.info.version).toBeTypeOf("string");
  });

  it("reads uses once per open, however many items are old", async () => {
    const real = getDb();
    const lists: string[] = [];
    const db = {
      repo: <T extends { id: string }>(name: string) => {
        const repo = real.repo<T>(name);
        return { ...repo, list: (o?: Parameters<typeof repo.list>[0]) => (lists.push(name), repo.list(o)) };
      },
    };
    const ids: string[] = [];
    for (const n of ["א", "ב", "ג", "ד"]) {
      const r = await addItem(real, { name: n, place: "מזווה", category: "אחר", amount: "5", want: "1" });
      if (!r.ok) throw new Error("add failed");
      ids.push(r.item.id);
    }
    await real.repo<Use>("inventory-uses").create({ itemId: ids[0], at: ago(100) });
    await real.repo<Use>("inventory-uses").create({ itemId: ids[0], at: ago(120) });
    const first = await loadSettingsPage(db, now);
    expect(first.learned.learning.find((r) => r.id === ids[0])?.lastUse).toBe("26/08/2026");
    lists.length = 0;
    const second = await loadSettingsPage(db, now);
    expect(lists.filter((n) => n === "inventory-uses")).toHaveLength(1);
    expect(second.learned.learning.find((r) => r.id === ids[0])?.lastUse).toBe("26/08/2026");
    expect(second.learned.learning.find((r) => r.id === ids[1])?.lastUse).toBe("");
  });

  it("keeps the last use up to date from the taps", async () => {
    const db = getDb();
    const r = await addItem(db, { name: "אורז", place: "מזווה", category: "אחר", amount: "5", want: "1" });
    if (!r.ok) throw new Error("add failed");
    await setAmount(db, r.item.id, 4, new Date(now.getTime() - 100 * 86_400_000));
    await loadSettingsPage(db, now);
    await setAmount(db, r.item.id, 3, new Date(now.getTime() - 100 * 86_400_000 + 1000));
    const row = (await loadSettingsPage(db, now)).learned.learning[0];
    expect(row.lastUse).toBe("26/08/2026");
    expect((await listItems(db))[0]).not.toHaveProperty("lastUseAt");
  });

  it("never touches expenses or projects", async () => {
    const real = getDb();
    const opened: string[] = [];
    const db = {
      repo: <T extends { id: string }>(name: string) => {
        opened.push(name);
        return real.repo<T>(name);
      },
    };
    await real.repo("expenses").create({ date: "2026-12-01" });
    await loadSettingsPage(db, now);
    expect(opened).not.toContain("expenses");
    expect(opened).not.toContain("projects");
  });
});
