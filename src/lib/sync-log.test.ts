import { describe, expect, it, vi } from "vitest";
import { createMemoryDb } from "@/lib/db/memory";
import type { Db } from "@/lib/db";
import {
  KEEP_DAYS,
  PAGE_SIZE,
  accountLabel,
  buildCard,
  buildCards,
  buildRows,
  cleanAccount,
  cleanCounts,
  clockText,
  countsText,
  isQuiet,
  loadSyncsView,
  logRun,
  parseFilter,
  parsePage,
  parsePerson,
  quietText,
  runTimeText,
  sourceText,
  type RunInput,
  type SyncRun,
} from "./sync-log";

const NOW = new Date("2026-12-04T12:30:00Z"); // 14:30 in Jerusalem
const base = (over: Partial<RunInput> = {}): RunInput => ({
  source: "riseup",
  startedAt: NOW,
  finishedAt: NOW,
  result: "ok",
  ...over,
});
const run = (over: Partial<SyncRun> = {}): SyncRun => ({
  id: "r",
  source: "riseup",
  startedAt: NOW.toISOString(),
  finishedAt: NOW.toISOString(),
  result: "ok",
  counts: {},
  note: "",
  manual: false,
  account: "",
  ...over,
});
const at = (iso: string, over: Partial<SyncRun> = {}) => run({ finishedAt: iso, startedAt: iso, ...over });

describe("logRun", () => {
  it("stores a clean run", async () => {
    const db = createMemoryDb();
    await logRun(db, base({ counts: { fetched: 5, added: 2.7, updated: -1, skipped: NaN }, note: "x".repeat(200), manual: true, account: "עדו" }));
    const [saved] = await db.repo<SyncRun>("sync-runs").list();
    expect(saved).toMatchObject({ source: "riseup", result: "ok", counts: { fetched: 5, added: 2 }, manual: true, account: "עדו" });
    expect(saved.note).toHaveLength(100);
    expect(saved.finishedAt).toBe(NOW.toISOString());
  });
  it("defaults: no counts, no note, not manual", async () => {
    const db = createMemoryDb();
    await logRun(db, base());
    expect(await db.repo<SyncRun>("sync-runs").list()).toMatchObject([{ counts: {}, note: "", manual: false, account: "" }]);
  });
  it("deletes at most 20 runs older than 14 days", async () => {
    const db = createMemoryDb();
    const repo = db.repo<SyncRun>("sync-runs");
    const old = new Date(NOW.getTime() - (KEEP_DAYS + 1) * 86_400_000).toISOString();
    const edge = new Date(NOW.getTime() - (KEEP_DAYS - 1) * 86_400_000).toISOString();
    for (let i = 0; i < 25; i++) await repo.create(run({ finishedAt: old }));
    await repo.create(run({ finishedAt: edge }));
    await logRun(db, base());
    expect(await repo.list()).toHaveLength(25 - 20 + 2);
    await logRun(db, base());
    expect(await repo.list()).toHaveLength(3);
  });
  it("never throws, never prints the error object", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = { repo: () => ({ create: async () => { throw new Error("secret-token"); } }) } as unknown as Db;
    await expect(logRun(boom, base())).resolves.toBeUndefined();
    const weird = { repo: () => ({ create: async () => { throw "x"; } }) } as unknown as Db;
    await logRun(weird, base());
    expect(spy).toHaveBeenCalledWith("sync-log: could not write", "Error");
    expect(spy).toHaveBeenCalledWith("sync-log: could not write", "unknown");
    expect(JSON.stringify(spy.mock.calls)).not.toContain("secret-token");
    spy.mockRestore();
  });
});

describe("cleaners", () => {
  it("cleanCounts keeps small whole numbers only", () => {
    expect(cleanCounts()).toEqual({});
    expect(cleanCounts({ added: 1, fetched: Infinity, updated: "3" as unknown as number })).toEqual({ added: 1 });
  });
  it("cleanAccount drops emails and long text", () => {
    expect(cleanAccount(undefined)).toBe("");
    expect(cleanAccount(" דפנה ")).toBe("דפנה");
    expect(cleanAccount("a@b.com")).toBe("");
    expect(cleanAccount("x".repeat(50))).toHaveLength(20);
  });
});

describe("text", () => {
  it("clock is 24h in Jerusalem", () => {
    expect(clockText("2026-12-04T12:30:00Z")).toBe("14:30");
    expect(clockText("2026-12-04T21:05:00Z")).toBe("23:05");
  });
  it("runTimeText", () => {
    expect(runTimeText(NOW.toISOString(), NOW)).toBe("היום 14:30");
    expect(runTimeText("2026-12-03T07:05:00Z", NOW)).toBe("אתמול 09:05");
    expect(runTimeText("2026-11-01T07:05:00Z", NOW)).toBe("01/11/2026 09:05");
  });
  it("countsText", () => {
    expect(countsText({ added: 2, updated: 1 })).toBe("2 חדשות · 1 עודכנה");
    expect(countsText({ added: 3 })).toBe("3 חדשות");
    expect(countsText({ added: 1 })).toBe("חדשה אחת");
    expect(countsText({ updated: 1 })).toBe("1 עודכנה");
    expect(countsText({ fetched: 4 })).toBe("");
  });
  it("quietText", () => {
    expect(quietText(1)).toBe("ריצה אחת בלי שינוי");
    expect(quietText(6)).toBe("6 ריצות בלי שינוי");
  });
  it("isQuiet", () => {
    expect(isQuiet(run())).toBe(true);
    expect(isQuiet(run({ counts: { added: 1 } }))).toBe(false);
    expect(isQuiet(run({ counts: { updated: 1 } }))).toBe(false);
    expect(isQuiet(run({ note: "השלמה (3 עד עכשיו)" }))).toBe(false);
    expect(isQuiet(run({ result: "error" }))).toBe(false);
  });
});

describe("buildRows", () => {
  it("collapses quiet runs of one source inside one hour", () => {
    const rows = buildRows([
      at("2026-12-04T12:50:00Z", { id: "a" }),
      at("2026-12-04T12:40:00Z", { id: "b" }),
      at("2026-12-04T12:30:00Z", { id: "g", source: "gmail", account: "עדו" }),
      at("2026-12-04T12:20:00Z", { id: "c" }),
      at("2026-12-04T11:50:00Z", { id: "d" }),
    ]);
    expect(rows).toEqual([
      { kind: "quiet", id: "a", time: "14:50", source: "ריסאפ · —", text: "3 ריצות בלי שינוי" },
      { kind: "quiet", id: "g", time: "14:30", source: "מייל · עדו", text: "ריצה אחת בלי שינוי" },
      { kind: "quiet", id: "d", time: "13:50", source: "ריסאפ · —", text: "ריצה אחת בלי שינוי" },
    ]);
  });
  it("shows runs with news and failures one by one", () => {
    const rows = buildRows([
      at("2026-12-04T12:50:00Z", { id: "a", result: "expired", note: "פג" }),
      at("2026-12-04T12:40:00Z", { id: "b", counts: { added: 2, updated: 1 }, manual: true }),
      at("2026-12-04T12:30:00Z", { id: "c", result: "off" }),
      at("2026-12-04T12:20:00Z", { id: "g", source: "gmail", account: "דפנה", counts: { added: 1 } }),
    ]);
    expect(rows).toEqual([
      { kind: "run", id: "a", time: "14:50", source: "ריסאפ · —", result: "הטוקן פג", failed: true, counts: "", note: "פג", manual: false },
      { kind: "run", id: "b", time: "14:40", source: "ריסאפ · —", result: "תקין", failed: false, counts: "2 חדשות · 1 עודכנה", note: "", manual: true },
      { kind: "run", id: "c", time: "14:30", source: "ריסאפ · —", result: "כבוי", failed: false, counts: "", note: "", manual: false },
      { kind: "run", id: "g", time: "14:20", source: "מייל · דפנה", result: "תקין", failed: false, counts: "חדשה אחת", note: "", manual: false },
    ]);
  });
});

describe("buildCard", () => {
  it("empty source", () => {
    expect(buildCard("gmail", [], NOW)).toEqual({
      source: "gmail", name: "מייל", account: "", title: "מייל", last: "", result: "עוד לא רץ", failed: false, today: "היום: אין חדש", lastOk: "",
    });
  });
  it("last run, today's news (not yesterday's), last success", () => {
    const runs = [
      at("2026-12-04T12:30:00Z", { result: "expired" }),
      at("2026-12-04T10:00:00Z", { counts: { added: 2, updated: 1 } }),
      at("2026-12-04T09:00:00Z", { counts: { added: 1 } }),
      at("2026-12-03T09:00:00Z", { counts: { added: 9 } }),
      at("2026-12-04T09:00:00Z", { source: "gmail", counts: { added: 7 } }),
    ];
    expect(buildCard("riseup", runs, NOW)).toEqual({
      source: "riseup", name: "ריסאפ", account: "", title: "ריסאפ", last: "היום 14:30", result: "הטוקן פג", failed: true,
      today: "היום: 3 חדשות · 1 עודכנה", lastOk: "היום 12:00",
    });
  });
  it("off is not a failure; no success yet", () => {
    const card = buildCard("riseup", [at("2026-12-04T12:30:00Z", { result: "off" })], NOW);
    expect(card).toMatchObject({ result: "כבוי", failed: false, lastOk: "" });
  });
});

describe("account labels and cards per account", () => {
  it("labels", () => {
    expect(accountLabel("דפנה")).toBe("דפנה");
    expect(accountLabel("")).toBe("—");
    expect(accountLabel(undefined)).toBe("—");
    expect(sourceText("gmail", "דפנה")).toBe("מייל · דפנה");
    expect(sourceText("riseup", "")).toBe("ריסאפ · —");
  });
  it("buildCard for one account only", () => {
    const runs = [
      at("2026-12-04T12:30:00Z", { source: "gmail", account: "דפנה", counts: { added: 1 } }),
      at("2026-12-04T12:00:00Z", { source: "gmail", account: "עדו", result: "expired" }),
    ];
    expect(buildCard("gmail", runs, NOW, "עדו")).toMatchObject({ title: "מייל · עדו", account: "עדו", result: "הטוקן פג", today: "היום: אין חדש" });
    expect(buildCard("gmail", runs, NOW, "")).toMatchObject({ title: "מייל · —", account: "—", result: "עוד לא רץ" });
    expect(buildCard("gmail", runs, NOW, "דפנה")).toMatchObject({ today: "היום: חדשה אחת" });
  });
  it("buildCards: one per source and account, an empty card for a source that never ran", () => {
    const runs = [
      at("2026-12-04T12:30:00Z", { source: "gmail", account: "דפנה" }),
      at("2026-12-04T12:20:00Z", { source: "gmail", account: "עדו" }),
      at("2026-12-04T12:10:00Z", { source: "gmail", account: "דפנה" }),
    ];
    expect(buildCards(runs, NOW).map((c) => c.title)).toEqual(["ריסאפ", "מייל · דפנה", "מייל · עדו"]);
    expect(buildCards([], NOW).map((c) => c.title)).toEqual(["ריסאפ", "מייל"]);
  });
  it("does not fold quiet runs of different accounts together", () => {
    const rows = buildRows([
      at("2026-12-04T12:30:00Z", { id: "a", source: "gmail", account: "דפנה" }),
      at("2026-12-04T12:20:00Z", { id: "b", source: "gmail", account: "עדו" }),
    ]);
    expect(rows.map((r) => r.source)).toEqual(["מייל · דפנה", "מייל · עדו"]);
  });
});

describe("person filter", () => {
  it("parsePerson", () => {
    expect(parsePerson("דפנה", ["דפנה", "עדו"])).toBe("דפנה");
    expect(parsePerson("x", ["דפנה"])).toBe("");
    expect(parsePerson(undefined, ["דפנה"])).toBe("");
  });
  it("loadSyncsView lists people and filters by person, with \"—\" for old runs", async () => {
    const db = createMemoryDb();
    const repo = db.repo<SyncRun>("sync-runs");
    const add = (account: string, source: "gmail" | "riseup", finishedAt: string) =>
      repo.create({ ...run({ source, account, finishedAt, startedAt: finishedAt, counts: { added: 1 } }), id: undefined } as never);
    await add("דפנה", "gmail", "2026-12-04T12:30:00Z");
    await add("עדו", "gmail", "2026-12-04T12:20:00Z");
    await add("עדו", "riseup", "2026-12-04T12:10:00Z");
    await add("", "riseup", "2026-12-04T12:00:00Z");
    const all = await loadSyncsView(db, {}, NOW);
    expect(all.people).toEqual(["דפנה", "עדו", "—"].sort((a, b) => a.localeCompare(b, "he")));
    expect(all.person).toBe("");
    expect(all.rows).toHaveLength(4);
    const daphna = await loadSyncsView(db, { person: "דפנה" }, NOW);
    expect(daphna.person).toBe("דפנה");
    expect(daphna.rows.map((r) => r.source)).toEqual(["מייל · דפנה"]);
    const adoGmail = await loadSyncsView(db, { person: "עדו", source: "gmail" }, NOW);
    expect(adoGmail.rows.map((r) => r.source)).toEqual(["מייל · עדו"]);
    const old = await loadSyncsView(db, { person: "—" }, NOW);
    expect(old.rows.map((r) => r.source)).toEqual(["ריסאפ · —"]);
    expect((await loadSyncsView(db, { person: "nobody" }, NOW)).rows).toHaveLength(4);
  });
});

describe("query parsing", () => {
  it("parseFilter / parsePage", () => {
    expect(parseFilter("gmail")).toBe("gmail");
    expect(parseFilter("x")).toBe("");
    expect(parseFilter(undefined)).toBe("");
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("1.5")).toBe(1);
    expect(parsePage(undefined)).toBe(1);
  });
});

describe("loadSyncsView", () => {
  async function seed(n: number) {
    const db = createMemoryDb();
    const repo = db.repo<SyncRun>("sync-runs");
    for (let i = 0; i < n; i++) {
      const iso = new Date(NOW.getTime() - i * 3_600_000 * 2).toISOString();
      await repo.create({ ...run({ finishedAt: iso, startedAt: iso, counts: { added: 1 } }), id: undefined } as never);
    }
    return db;
  }
  it("defaults to everything, newest first, with both cards", async () => {
    const db = await seed(2);
    await db.repo<SyncRun>("sync-runs").create({ ...run({ source: "gmail", finishedAt: "2026-12-04T13:00:00Z" }), id: undefined } as never);
    const view = await loadSyncsView(db, {}, NOW);
    expect(view.cards.map((c) => c.source)).toEqual(["riseup", "gmail"]);
    expect(view.filter).toBe("");
    expect(view.page).toBe(1);
    expect(view.hasNext).toBe(false);
    expect(view.rows.map((r) => r.time)).toEqual(["15:00", "14:30", "12:30"]);
  });
  it("works without a query or now", async () => {
    expect((await loadSyncsView(createMemoryDb())).rows).toEqual([]);
  });
  it("filters by source and pages by 50", async () => {
    const db = await seed(PAGE_SIZE + 5);
    await db.repo<SyncRun>("sync-runs").create({ ...run({ source: "gmail" }), id: undefined } as never);
    const first = await loadSyncsView(db, { source: "riseup" }, NOW);
    expect(first.rows).toHaveLength(PAGE_SIZE);
    expect(first.hasNext).toBe(true);
    const second = await loadSyncsView(db, { source: "riseup", page: "2" }, NOW);
    expect(second.rows).toHaveLength(5);
    expect(second.hasNext).toBe(false);
    expect((await loadSyncsView(db, { source: "gmail" }, NOW)).rows).toHaveLength(1);
  });
});
