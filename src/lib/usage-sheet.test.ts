import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/lib/db";
import { createMemoryDb } from "@/lib/db/memory";
import type { UsageBatch, UsageEvent } from "@/lib/usage-events";
import {
  AREAS,
  areaOf,
  buildDataTab,
  buildGeneralTab,
  buildSheet,
  buildUsageTabs,
  DATA_SOURCES,
  israelTime,
  MAX_BATCHES,
  MAX_COUNT,
  OTHER_AREA,
  runUsageSheet,
  SHEET_NAME,
  SHEET_RUN_TEXT,
  writeSheet,
  writeUsageSheetNow,
  type Tab,
} from "./usage-sheet";

const NOW = new Date("2026-12-17T01:00:00Z"); // 03:00 in Israel
const DAY = 86_400_000;
const ago = (days: number) => NOW.getTime() - days * DAY;
const batch = (events: UsageEvent[]): UsageBatch => ({ id: "b", user: "u", at: NOW.toISOString(), events });
const view = (path: string, days: number): UsageEvent => ({ t: "view", path, from: "", at: ago(days) });

afterEach(() => vi.restoreAllMocks());

describe("areaOf", () => {
  it("takes the longest matching path", () => {
    expect(areaOf("/expenses")).toBe("הוצאות (החודש)");
    expect(areaOf("/expenses/inbox")).toBe("תנועות מהבנק");
    expect(areaOf("/expenses/:id/edit")).toBe("הוצאות (החודש)");
    expect(areaOf("/smart-home/graphs?period=7d")).toBe("גרפים");
  });
  it("the home page is only the root", () => {
    expect(areaOf("/")).toBe("בית");
    expect(areaOf("/?day=2026-12-17")).toBe("בית");
    expect(areaOf("/privacy")).toBe(OTHER_AREA);
    expect(areaOf("/expensesx")).toBe(OTHER_AREA);
  });
});

describe("israelTime", () => {
  it("shows Israel wall-clock time", () => {
    expect(israelTime(NOW.getTime())).toBe("2026-12-17 03:00");
    expect(israelTime(undefined)).toBe("");
  });
});

describe("buildUsageTabs", () => {
  const tabs = buildUsageTabs(
    [
      batch([
        view("/inventory", 1),
        view("/inventory", 10),
        view("/inventory", 60),
        view("/meals", 2),
        { t: "view", path: "/meals", from: "", at: NOW.getTime() + 1000 }, // future: skipped
        { t: "tap", name: "x", href: "", at: ago(1) },
        { t: "back", from: "/meals", to: "/", after: 2000, at: ago(1) },
        { t: "back", from: "/meals", to: "/", after: 9000, at: ago(1) }, // slow: not counted
        { t: "back", from: "/meals", to: "/", after: 1000, at: ago(40) }, // old: not counted
        { t: "add", kind: "expense", ms: 9000, at: ago(1) },
        { t: "add", kind: "expense", ms: 3000, at: ago(2) },
        { t: "add", kind: "item", ms: 5000, at: ago(3) },
        { t: "add", kind: "item", ms: 1000, at: ago(4) },
        { t: "add", kind: "item", ms: 2000, at: ago(5) },
        { t: "add", kind: "item", ms: 99000, at: ago(50) }, // old
      ]),
      batch([view("/zzz", 3), view("/aaa", 3)]),
    ],
    NOW,
  );
  const row = (t: Tab, key: string) => t.rows.find((r) => r[0] === key);

  it("counts visits per area in each window, with the last visit and quick backs", () => {
    expect(tabs.areas.rows[0]).toEqual(["אזור", "ביקורים 7 ימים", "ביקורים 30 ימים", "ביקורים 90 ימים", "ביקור אחרון", "יציאה מהירה 30 ימים"]);
    expect(row(tabs.areas, "מלאי")).toEqual(["מלאי", 1, 2, 3, israelTime(ago(1)), 0]);
    expect(row(tabs.areas, "ארוחות")).toEqual(["ארוחות", 1, 1, 1, israelTime(ago(2)), 1]);
    expect(row(tabs.areas, OTHER_AREA)?.slice(1, 4)).toEqual([2, 2, 2]);
  });
  it("lists every area, also one with no visits", () => {
    expect(row(tabs.areas, "ספר הבית")).toEqual(["ספר הבית", 0, 0, 0, "", 0]);
    expect(tabs.areas.rows).toHaveLength(AREAS.length + 2); // header + areas + אחר
  });
  it("lists pages, most visited first, then by name", () => {
    expect(tabs.pages.rows[0][0]).toBe("דף");
    expect(tabs.pages.rows.slice(1).map((r) => r[0])).toEqual(["/inventory", "/aaa", "/meals", "/zzz"]);
  });
  it("counts recent adds and their median time", () => {
    expect(tabs.adds).toEqual([
      { kind: "expense", count: 2, medianMs: 6000 },
      { kind: "item", count: 3, medianMs: 2000 },
    ]);
  });
  it("keeps the first and last event times", () => {
    expect(tabs.firstAt).toBe(ago(60));
    expect(tabs.lastAt).toBe(ago(1));
  });
  it("an empty house has no times and no adds", () => {
    const empty = buildUsageTabs([], NOW);
    expect(empty.firstAt).toBeUndefined();
    expect(empty.adds).toEqual([
      { kind: "expense", count: 0, medianMs: undefined },
      { kind: "item", count: 0, medianMs: undefined },
    ]);
  });
});

describe("buildGeneralTab", () => {
  it("says when it was written and how much data there is", () => {
    const tab = buildGeneralTab(buildUsageTabs([batch([view("/", 2.5), { t: "add", kind: "expense", ms: 4400, at: ago(1) }])], NOW), 1, NOW);
    expect(tab.title).toBe("כללי");
    expect(tab.rows).toEqual([
      ["עודכן", "2026-12-17 03:00"],
      ["נתוני שימוש מאז", israelTime(ago(2.5))],
      ["ימים עם נתונים", 3],
      ["פעולה אחרונה באפליקציה", israelTime(ago(1))],
      ["הוספות של הוצאה ב־30 ימים", 1],
      ["זמן חציוני להוספת הוצאה (שניות)", 4],
      ["הוספות של פריט למלאי ב־30 ימים", 0],
      ["זמן חציוני להוספת פריט למלאי (שניות)", ""],
    ]);
  });
  it("notes when the read was cut short", () => {
    const tab = buildGeneralTab(buildUsageTabs([], NOW), MAX_BATCHES, NOW);
    expect(tab.rows[2]).toEqual(["ימים עם נתונים", 0]);
    expect(tab.rows[4][0]).toBe("הערה");
  });
});

describe("buildDataTab", () => {
  it("counts each source and reads the last change from the history", async () => {
    const db = createMemoryDb();
    await db.repo("expenses").create({ amount: 1 });
    await db.repo("expenses").create({ amount: 2 });
    await db.repo("bank-transactions").create({ status: "pending" });
    await db.repo("bank-transactions").create({ status: "approved" });
    await db.repo("projects").create({ name: "a" });
    await db.repo("projects").create({ name: "b", deletedAt: "2026-12-01" });
    const audit = db.repo("audit");
    await audit.create({ section: "expenses", at: new Date(ago(1)).toISOString() });
    await audit.create({ section: "expenses", at: new Date(ago(40)).toISOString() });
    await audit.create({ section: "settings", at: new Date(ago(5)).toISOString() });
    const tab = await buildDataTab(db, NOW);
    expect(tab.rows[0]).toEqual(["מה", "כמה יש", "שינוי אחרון", "שינויים 30 ימים"]);
    const row = (name: string) => tab.rows.find((r) => r[0] === name);
    expect(row("הוצאות")).toEqual(["הוצאות", 2, israelTime(ago(1)), 1]);
    expect(row("תנועות מהבנק שממתינות לאישור")).toEqual(["תנועות מהבנק שממתינות לאישור", 1, "", ""]);
    expect(row("פרויקטים")).toEqual(["פרויקטים", 1, "", 0]);
    expect(row("הגדרות")).toEqual(["הגדרות", "", israelTime(ago(5)), 1]);
    expect(tab.rows).toHaveLength(DATA_SOURCES.length + 2);
  });
  it("shows a count at the cap with a plus", async () => {
    const many = Array.from({ length: MAX_COUNT }, (_, i) => ({ id: String(i) }));
    const db = { repo: () => ({ list: async () => many }) } as unknown as Db;
    const tab = await buildDataTab(db, NOW);
    expect(tab.rows[1][1]).toBe(`${MAX_COUNT}+`);
  });
});

describe("buildSheet", () => {
  it("reads the last 90 days of usage and builds the tabs in order", async () => {
    const db = createMemoryDb();
    await db.repo<UsageBatch>("usage-events").create({ user: "u", at: new Date(ago(1)).toISOString(), events: [view("/meals", 1)] });
    await db.repo<UsageBatch>("usage-events").create({ user: "u", at: new Date(ago(100)).toISOString(), events: [view("/media", 100)] });
    const tabs = await buildSheet(db, NOW);
    expect(tabs.map((t) => t.title)).toEqual(["כללי", "אזורים", "דפים", "נתונים"]);
    expect(tabs[2].rows.slice(1).map((r) => r[0])).toEqual(["/meals"]);
  });
});

type Call = { url: string; method: string; body?: unknown; auth?: string };

function google(opts: { files?: { id: string }[]; sheets?: string[]; fail?: string; noToken?: boolean } = {}) {
  const calls: Call[] = [];
  const fetchFn = vi.fn(async (url: string, init?: RequestInit) => {
    const headers = (init?.headers ?? {}) as Record<string, string>;
    calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined, auth: headers.authorization });
    if (url.startsWith("http://metadata")) {
      return opts.noToken ? new Response("", { status: 500 }) : Response.json({ access_token: "tok" });
    }
    if (opts.fail && url.includes(opts.fail)) return new Response("", { status: 403 });
    if (url.includes("/drive/v3/files")) return Response.json(opts.files ? { files: opts.files } : {});
    if (url.includes("?fields=sheets")) {
      return Response.json(opts.sheets ? { sheets: opts.sheets.map((title) => ({ properties: { title } })) } : {});
    }
    return Response.json({});
  });
  return { calls, fetchFn };
}

const TABS: Tab[] = [
  { title: "כללי", rows: [["עודכן", "x"]] },
  { title: "אזורים", rows: [["אזור", 1]] },
];

describe("writeSheet", () => {
  it("finds the sheet by name, adds missing tabs, clears and writes", async () => {
    const g = google({ files: [{ id: "S1" }], sheets: ["Sheet1", "כללי"] });
    expect(await writeSheet(TABS, g.fetchFn)).toBe("ok");
    const [token, find, meta, add, clear, write] = g.calls;
    expect(token.url).toContain("scopes=https://www.googleapis.com/auth/drive.metadata.readonly,https://www.googleapis.com/auth/spreadsheets");
    expect(new URL(find.url).searchParams.get("q")).toBe(
      `name = '${SHEET_NAME}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
    );
    expect(find.auth).toBe("Bearer tok");
    expect(meta.url).toContain("/spreadsheets/S1?fields=");
    expect(add.body).toEqual({ requests: [{ addSheet: { properties: { title: "אזורים", rightToLeft: true } } }] });
    expect(clear.body).toEqual({ ranges: ["'כללי'", "'אזורים'"] });
    expect(write.url).toContain("/S1/values:batchUpdate");
    expect(write.body).toEqual({
      valueInputOption: "RAW",
      data: [
        { range: "'כללי'!A1", values: [["עודכן", "x"]] },
        { range: "'אזורים'!A1", values: [["אזור", 1]] },
      ],
    });
  });
  it("adds no tab when all are there", async () => {
    const g = google({ files: [{ id: "S1" }], sheets: ["כללי", "אזורים"] });
    await writeSheet(TABS, g.fetchFn);
    expect(g.calls.some((c) => c.url.endsWith(":batchUpdate") && !c.url.includes("values"))).toBe(false);
  });
  it("adds all tabs to a sheet with none listed", async () => {
    const g = google({ files: [{ id: "S1" }] });
    await writeSheet(TABS, g.fetchFn);
    expect((g.calls[3].body as { requests: unknown[] }).requests).toHaveLength(2);
  });
  it("does nothing when no sheet is shared with the app", async () => {
    const g = google();
    expect(await writeSheet(TABS, g.fetchFn)).toBe("no-sheet");
    expect(g.calls).toHaveLength(2);
  });
  it("throws without a token or on an API error", async () => {
    await expect(writeSheet(TABS, google({ noToken: true }).fetchFn)).rejects.toThrow("no token");
    await expect(writeSheet(TABS, google({ fail: "/drive/" }).fetchFn)).rejects.toThrow("google api 403");
  });
});

describe("runUsageSheet", () => {
  const env = { K_SERVICE: "home-app" };
  it("skips outside Cloud Run", async () => {
    const f = vi.fn();
    expect(await runUsageSheet(createMemoryDb(), NOW, {}, f)).toBe(true);
    expect(await runUsageSheet(createMemoryDb())).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });
  it("writes the sheet", async () => {
    const g = google({ files: [{ id: "S1" }], sheets: [] });
    expect(await runUsageSheet(createMemoryDb(), NOW, env, g.fetchFn)).toBe(true);
    expect(g.calls.at(-1)?.url).toContain("values:batchUpdate");
  });
  it("is done when no sheet is shared, and says so", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runUsageSheet(createMemoryDb(), NOW, env, google().fetchFn)).toBe(true);
    expect(log).toHaveBeenCalledWith("usage-sheet: no sheet shared with the app");
  });
  it("fails, to be retried, on an error, and never throws", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await runUsageSheet(createMemoryDb(), NOW, env, google({ fail: "/drive/" }).fetchFn)).toBe(false);
    expect(log).toHaveBeenLastCalledWith("usage-sheet: could not write", "google api 403");
    expect(await runUsageSheet(createMemoryDb(), NOW, env, vi.fn(() => Promise.reject("boom")))).toBe(false);
    expect(log).toHaveBeenLastCalledWith("usage-sheet: could not write", "unknown");
  });
});

describe("writeUsageSheetNow", () => {
  it("says what happened", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const env = { K_SERVICE: "home-app" };
    expect(await writeUsageSheetNow(createMemoryDb(), NOW, {}, vi.fn())).toBe("skipped");
    expect(await writeUsageSheetNow(createMemoryDb())).toBe("skipped");
    expect(await writeUsageSheetNow(createMemoryDb(), NOW, env, google({ files: [{ id: "S1" }] }).fetchFn)).toBe("ok");
    expect(await writeUsageSheetNow(createMemoryDb(), NOW, env, google().fetchFn)).toBe("no-sheet");
    expect(await writeUsageSheetNow(createMemoryDb(), NOW, env, google({ fail: "/drive/" }).fetchFn)).toBe("error");
    expect(Object.keys(SHEET_RUN_TEXT).sort()).toEqual(["error", "no-sheet", "ok", "skipped"]);
  });
});
