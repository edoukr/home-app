// Nightly usage summary (Edo, 2026-12-17). The app writes house totals of page visits and of
// what each room holds to a Google Sheet in Edo's Drive, so an interview about weak areas can
// read it with no work from him. The sheet is found by name among the files shared with the
// app's service account: its id is not in the repo or in secrets. No bank amounts, no
// transactions, no names and no split by person.
import type { Db } from "@/lib/db";
import { METADATA_TOKEN_URL } from "@/lib/gemini";
import { USAGE_COLLECTION, QUICK_BACK_MS, type UsageBatch } from "@/lib/usage-events";

type Env = Record<string, string | undefined>;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const SHEET_NAME = "home-app — סיכום שימוש";
export const SHEET_SCOPES = [
  "https://www.googleapis.com/auth/drive.metadata.readonly",
  "https://www.googleapis.com/auth/spreadsheets",
];
export const DRIVE_FILES_URL = "https://www.googleapis.com/drive/v3/files";
export const SHEETS_URL = "https://sheets.googleapis.com/v4/spreadsheets";
/** Most usage batches read in one run (90 days of the house's use fit well under this). */
export const MAX_BATCHES = 20_000;
/** Most documents counted per collection. A count at the cap is shown with a "+". */
export const MAX_COUNT = 10_000;
/** Visit windows, in days. Usage events are kept 90 days. */
export const WINDOWS = [7, 30, 90] as const;
/** Quick backs and changes are counted over this many days. */
export const RECENT_DAYS = 30;

const DAY_MS = 86_400_000;

export type Area = { name: string; paths: string[] };

/** The app's areas, as the bottom bar and room tabs name them. A path counts for the area with the longest matching prefix. */
export const AREAS: Area[] = [
  { name: "בית", paths: ["/"] },
  { name: "הוצאות (החודש)", paths: ["/expenses"] },
  { name: "תנועות מהבנק", paths: ["/expenses/inbox"] },
  { name: "תקציב", paths: ["/expenses/budgets"] },
  { name: "חשבונות", paths: ["/expenses/bills"] },
  { name: "מגמות", paths: ["/expenses/trends"] },
  { name: "מלאי", paths: ["/inventory"] },
  { name: "קניות", paths: ["/inventory/shopping"] },
  { name: "ארוחות", paths: ["/meals"] },
  { name: "מטלות היום", paths: ["/chores"] },
  { name: "כל המטלות", paths: ["/chores/all"] },
  { name: "פרויקטים", paths: ["/projects"] },
  { name: "ספר הבית", paths: ["/house-book"] },
  { name: "בית חכם", paths: ["/smart-home"] },
  { name: "גרפים", paths: ["/smart-home/graphs"] },
  { name: "סרטים וסדרות", paths: ["/media"] },
  { name: "הגדרות", paths: ["/settings"] },
  { name: "שלי", paths: ["/me"] },
];
export const OTHER_AREA = "אחר";

const pathOnly = (path: string) => path.split("?")[0];

/** The area of a folded usage path. "/" matches only the home page itself. */
export function areaOf(path: string): string {
  const p = pathOnly(path);
  let best: { name: string; len: number } | undefined;
  for (const area of AREAS) {
    for (const prefix of area.paths) {
      const hit = prefix === "/" ? p === "/" : p === prefix || p.startsWith(`${prefix}/`);
      if (hit && (!best || prefix.length > best.len)) best = { name: area.name, len: prefix.length };
    }
  }
  return best?.name ?? OTHER_AREA;
}

const timeFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Jerusalem",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Israel time as "YYYY-MM-DD HH:MM", or "" when there is none. */
export function israelTime(ms: number | undefined): string {
  if (ms === undefined) return "";
  const p = Object.fromEntries(timeFormat.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

type Tally = { windows: number[]; last?: number; quickBacks: number };

const emptyTally = (): Tally => ({ windows: WINDOWS.map(() => 0), quickBacks: 0 });

export type Cell = string | number;
export type Tab = { title: string; rows: Cell[][] };

export type UsageTabs = {
  areas: Tab;
  pages: Tab;
  /** First and last event times seen, and the add counts and speeds of the last RECENT_DAYS. */
  firstAt?: number;
  lastAt?: number;
  adds: { kind: string; count: number; medianMs?: number }[];
};

const median = (xs: number[]): number | undefined => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
};

const ADD_NAMES: Record<string, string> = { expense: "הוצאה", item: "פריט למלאי" };

/** Visits per area and per page (house totals), with the last visit and quick backs. Every area gets a row, also one with no visits. */
export function buildUsageTabs(batches: readonly UsageBatch[], now: Date): UsageTabs {
  const nowMs = now.getTime();
  const areas = new Map<string, Tally>(AREAS.map((a) => [a.name, emptyTally()]));
  const pages = new Map<string, Tally>();
  const addMs = new Map<string, number[]>();
  let firstAt: number | undefined;
  let lastAt: number | undefined;
  const recentSince = nowMs - RECENT_DAYS * DAY_MS;
  const tallyOf = (map: Map<string, Tally>, key: string) => {
    let t = map.get(key);
    if (!t) map.set(key, (t = emptyTally()));
    return t;
  };
  for (const batch of batches) {
    for (const e of batch.events) {
      if (e.at > nowMs) continue;
      firstAt = firstAt === undefined ? e.at : Math.min(firstAt, e.at);
      lastAt = lastAt === undefined ? e.at : Math.max(lastAt, e.at);
      if (e.t === "view") {
        for (const t of [tallyOf(areas, areaOf(e.path)), tallyOf(pages, e.path)]) {
          WINDOWS.forEach((days, i) => {
            if (e.at >= nowMs - days * DAY_MS) t.windows[i]++;
          });
          t.last = t.last === undefined ? e.at : Math.max(t.last, e.at);
        }
      } else if (e.t === "back" && e.after <= QUICK_BACK_MS && e.at >= recentSince) {
        tallyOf(areas, areaOf(e.from)).quickBacks++;
        tallyOf(pages, e.from).quickBacks++;
      } else if (e.t === "add" && e.at >= recentSince) {
        const list = addMs.get(e.kind) ?? [];
        list.push(e.ms);
        addMs.set(e.kind, list);
      }
    }
  }
  const header = ["", ...WINDOWS.map((d) => `ביקורים ${d} ימים`), "ביקור אחרון", `יציאה מהירה ${RECENT_DAYS} ימים`];
  const toRows = (map: Map<string, Tally>) =>
    [...map.entries()]
      .sort((a, b) => b[1].windows[2] - a[1].windows[2] || a[0].localeCompare(b[0]))
      .map(([key, t]) => [key, ...t.windows, israelTime(t.last), t.quickBacks]);
  return {
    areas: { title: "אזורים", rows: [["אזור", ...header.slice(1)], ...toRows(areas)] },
    pages: { title: "דפים", rows: [["דף", ...header.slice(1)], ...toRows(pages)] },
    firstAt,
    lastAt,
    adds: Object.keys(ADD_NAMES).map((kind) => {
      const list = addMs.get(kind) ?? [];
      return { kind, count: list.length, medianMs: median(list) };
    }),
  };
}

type Dated = { id: string } & Record<string, unknown>;

/** What a room holds: a collection to count and, where the history page logs it, its section. */
export type DataSource = {
  name: string;
  collection: string;
  /** Audit section for the last change and the count of recent changes. */
  section?: string;
  /** Only documents that pass are counted. */
  keep?: (doc: Dated) => boolean;
};

export const DATA_SOURCES: DataSource[] = [
  { name: "הוצאות", collection: "expenses", section: "expenses" },
  { name: "תנועות מהבנק שממתינות לאישור", collection: "bank-transactions", keep: (d) => d.status === "pending" },
  { name: "פריטים במלאי", collection: "inventory", section: "inventory" },
  { name: "שימושים במלאי", collection: "inventory-uses" },
  { name: "ארוחות", collection: "meals" },
  { name: "מטלות", collection: "chores", section: "chores" },
  { name: "ביצועי מטלות", collection: "chore-log" },
  { name: "פרויקטים", collection: "projects", section: "projects", keep: (d) => !d.deletedAt },
  { name: "מכשירים בספר הבית", collection: "appliances" },
  { name: "קבלות", collection: "receipts" },
  { name: "משימות", collection: "todos" },
  { name: "חנויות", collection: "stores" },
];
export const SETTINGS_ROW = "הגדרות";

type AuditRow = { id: string; section: string; at: string };

const countText = (n: number, capped: boolean): Cell => (capped ? `${n}+` : n);

/** One row per data source: how many there are, the last change in the history and the changes of the last RECENT_DAYS. */
export async function buildDataTab(db: Db, now: Date): Promise<Tab> {
  const since = new Date(now.getTime() - RECENT_DAYS * DAY_MS).toISOString();
  const audit = await db.repo<AuditRow>("audit").list({ orderBy: { field: "at", direction: "desc" }, limit: MAX_COUNT });
  const last = new Map<string, string>();
  const recent = new Map<string, number>();
  for (const e of audit) {
    if (!last.has(e.section)) last.set(e.section, e.at);
    if (e.at >= since) recent.set(e.section, (recent.get(e.section) ?? 0) + 1);
  }
  const auditCells = (section: string | undefined): Cell[] =>
    section ? [last.has(section) ? israelTime(Date.parse(last.get(section)!)) : "", recent.get(section) ?? 0] : ["", ""];
  const rows: Cell[][] = [["מה", "כמה יש", "שינוי אחרון", `שינויים ${RECENT_DAYS} ימים`]];
  for (const source of DATA_SOURCES) {
    const docs = await db.repo<Dated>(source.collection).list({ limit: MAX_COUNT });
    const kept = source.keep ? docs.filter(source.keep) : docs;
    rows.push([source.name, countText(kept.length, docs.length >= MAX_COUNT), ...auditCells(source.section)]);
  }
  rows.push([SETTINGS_ROW, "", ...auditCells("settings")]);
  return { title: "נתונים", rows };
}

/** The general tab: when the sheet was written, how much usage data there is, and how fast adds are. */
export function buildGeneralTab(usage: UsageTabs, batchCount: number, now: Date): Tab {
  const days = usage.firstAt === undefined ? 0 : Math.floor((now.getTime() - usage.firstAt) / DAY_MS) + 1;
  const rows: Cell[][] = [
    ["עודכן", israelTime(now.getTime())],
    ["נתוני שימוש מאז", israelTime(usage.firstAt)],
    ["ימים עם נתונים", days],
    ["פעולה אחרונה באפליקציה", israelTime(usage.lastAt)],
  ];
  if (batchCount >= MAX_BATCHES) rows.push(["הערה", `נקראו רק ${MAX_BATCHES} רשומות שימוש, החדשות ביותר`]);
  for (const add of usage.adds) {
    const name = ADD_NAMES[add.kind];
    rows.push([`הוספות של ${name} ב־${RECENT_DAYS} ימים`, add.count]);
    rows.push([`זמן חציוני להוספת ${name} (שניות)`, add.medianMs === undefined ? "" : Math.round(add.medianMs / 1000)]);
  }
  return { title: "כללי", rows };
}

/** All tabs, in sheet order. */
export async function buildSheet(db: Db, now: Date): Promise<Tab[]> {
  const since = new Date(now.getTime() - Math.max(...WINDOWS) * DAY_MS).toISOString();
  const batches = await db.repo<UsageBatch>(USAGE_COLLECTION).list({
    where: [{ field: "at", op: ">=", value: since }],
    orderBy: { field: "at", direction: "desc" },
    limit: MAX_BATCHES,
  });
  const usage = buildUsageTabs(batches, now);
  return [buildGeneralTab(usage, batches.length, now), usage.areas, usage.pages, await buildDataTab(db, now)];
}

async function call<T>(fetchFn: FetchFn, url: string, token: string, body?: unknown): Promise<T> {
  const res = await fetchFn(url, {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`google api ${res.status}`);
  return (await res.json()) as T;
}

/** A tab name inside an A1 range. */
const quoted = (title: string) => `'${title.replace(/'/g, "''")}'`;

export type WriteResult = "ok" | "no-sheet";

/** Write the tabs to the sheet named SHEET_NAME: add missing tabs, clear them and write the values. Throws on an API error. */
export async function writeSheet(tabs: Tab[], fetchFn: FetchFn = fetch): Promise<WriteResult> {
  const tokenRes = await fetchFn(`${METADATA_TOKEN_URL}?scopes=${SHEET_SCOPES.join(",")}`, { headers: { "metadata-flavor": "Google" } });
  if (!tokenRes.ok) throw new Error("no token");
  const token = ((await tokenRes.json()) as { access_token: string }).access_token;
  const q = `name = '${SHEET_NAME.replace(/'/g, "\\'")}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`;
  const found = await call<{ files?: { id: string }[] }>(
    fetchFn,
    `${DRIVE_FILES_URL}?${new URLSearchParams({ q, orderBy: "modifiedTime desc", pageSize: "1", fields: "files(id)" })}`,
    token,
  );
  const id = found.files?.[0]?.id;
  if (!id) return "no-sheet";
  const base = `${SHEETS_URL}/${encodeURIComponent(id)}`;
  const meta = await call<{ sheets?: { properties: { title: string } }[] }>(fetchFn, `${base}?fields=sheets.properties.title`, token);
  const have = new Set((meta.sheets ?? []).map((s) => s.properties.title));
  const missing = tabs.filter((t) => !have.has(t.title));
  if (missing.length) {
    await call(fetchFn, `${base}:batchUpdate`, token, {
      requests: missing.map((t) => ({ addSheet: { properties: { title: t.title, rightToLeft: true } } })),
    });
  }
  await call(fetchFn, `${base}/values:batchClear`, token, { ranges: tabs.map((t) => quoted(t.title)) });
  await call(fetchFn, `${base}/values:batchUpdate`, token, {
    valueInputOption: "RAW",
    data: tabs.map((t) => ({ range: `${quoted(t.title)}!A1`, values: t.rows })),
  });
  return "ok";
}

export type SheetRun = WriteResult | "error" | "skipped";

/** What the "update now" button says for each result. */
export const SHEET_RUN_TEXT: Record<SheetRun, string> = {
  ok: "הגיליון עודכן",
  "no-sheet": "לא נמצא גיליון ששותף עם האפליקציה",
  error: "לא הצלחתי לכתוב לגיליון. אפשר לנסות שוב.",
  skipped: "הגיליון נכתב רק כשהאפליקציה רצה בשרת",
};

/** Build and write the sheet now. Never throws. */
export async function writeUsageSheetNow(db: Db, now: Date = new Date(), env: Env = process.env, fetchFn: FetchFn = fetch): Promise<SheetRun> {
  // Only on Cloud Run (it sets K_SERVICE): the metadata server is there. Local and test runs skip it.
  if (!env.K_SERVICE) return "skipped";
  try {
    const result = await writeSheet(await buildSheet(db, now), fetchFn);
    if (result === "no-sheet") console.error("usage-sheet: no sheet shared with the app");
    return result;
  } catch (err) {
    console.error("usage-sheet: could not write", err instanceof Error ? err.message : "unknown");
    return "error";
  }
}

/** The nightly job. True when done (also when the sheet is not shared, so it is not retried every tick). */
export async function runUsageSheet(db: Db, now: Date = new Date(), env: Env = process.env, fetchFn: FetchFn = fetch): Promise<boolean> {
  return (await writeUsageSheetNow(db, now, env, fetchFn)) !== "error";
}
