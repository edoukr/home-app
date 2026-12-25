// The daily product decision deck (PRODUCT.md, "How the product changes").
// .github/workflows/decision-deck.yml writes it to the repo's `decision-deck` branch
// (deck JSON + screenshots of test data). This page reads it from there, and a pick is
// sent to build-queue.yml as a dispatch input: an option labels the issue `approved`
// and records the option, an answer in words does the same with Edo's text, "no" closes
// it, "later" changes nothing on GitHub. The page filters by status, type and page.
import type { Db } from "@/lib/db";

type Env = Record<string, string | undefined>;
type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export const REPO = "edoukr/home-app";
export const QUEUE_WORKFLOW = "build-queue.yml";
export const DECK_RAW = `https://raw.githubusercontent.com/${REPO}/decision-deck`;
const PICKS = "deck-picks";

export type Gains = "edo" | "dafna" | "both";
/** The proposal's type, from its issue labels (decision-deck.mjs). */
export type Kind = "design" | "ux" | "dev" | "other";
export type DeckOption = { key: string; text: string; recommended: boolean };
export type DeckSource = { text: string; url?: string };
export type DeckSection = {
  issue: number;
  title: string;
  url: string;
  why: string;
  gains: Gains;
  basedOn: DeckSource[];
  options: DeckOption[];
  howToTell?: string;
  rule?: number;
  route?: string;
  kind?: Kind;
  /** Absolute image URLs. */
  today?: string;
  mock?: string;
};
export type Deck = { id: string; createdAt: string; waiting: number; sections: DeckSection[] };
export type DeckLoad = { status: "ok"; deck: Deck } | { status: "none" } | { status: "error" };

export type PickKind = "option" | "text" | "no" | "later";
export type Pick = { id: string; deck: string; issue: number; pick: PickKind; option?: string; text?: string; at: string; by: string };

/** Longest answer in words. A workflow dispatch input has room for much more. */
export const TEXT_MAX = 1000;

export const GAINS_TEXT: Record<Gains, string> = { edo: "עדו", dafna: "דפנה", both: "שניכם" };
export const GAINS_LABEL: Record<Gains, string> = { edo: "מרוויח", dafna: "מרוויחה", both: "מרוויחים" };
/** Option letters as shown: A -> א. */
export const LETTERS: Record<string, string> = { A: "א", B: "ב", C: "ג", D: "ד", E: "ה" };

export const DECIDE_ERRORS = {
  gone: "ההצעה כבר לא בחבילה. רעננו את הדף.",
  started: "הבנייה כבר התחילה. שינוי ייכנס כתיקון.",
  failed: "השליחה לא הצליחה, נסו שוב",
  empty: "כתבו תשובה לפני השליחה",
} as const;

const set = (v: string | undefined) => {
  const s = (v ?? "").trim();
  return s && s !== "unset" ? s : "";
};

/** Where the deck branch is read from. Tests point it at a fake server. */
export function deckBase(env: Env = process.env): string {
  return (set(env.DECK_BASE_URL) || DECK_RAW).replace(/\/+$/, "");
}

const str = (v: unknown, max = 4000): string | null => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const httpUrl = (v: unknown): string | undefined => {
  const s = str(v, 500);
  return s && /^https?:\/\/[^\s"'<>]+$/.test(s) ? s : undefined;
};
const shot = (v: unknown, issue: number, kind: "today" | "mock") => (v === `${issue}-${kind}.png` ? v : undefined);

function parseSection(raw: unknown, imageBase: string): DeckSection | null {
  const s = (raw ?? {}) as Record<string, unknown>;
  const issue = s.issue;
  const title = str(s.title, 200);
  const why = str(s.why);
  const url = httpUrl(s.url);
  if (!Number.isInteger(issue) || (issue as number) <= 0 || !title || !why || !url) return null;
  const n = issue as number;
  if (!["edo", "dafna", "both"].includes(s.gains as string)) return null;

  const options = (Array.isArray(s.options) ? s.options : [])
    .map((o: Record<string, unknown>) => ({ key: o?.key, text: str(o?.text, 1000), recommended: o?.recommended === true }))
    .filter((o): o is DeckOption => typeof o.key === "string" && o.key in LETTERS && !!o.text);
  if (options.length < 2) return null;

  const basedOn: DeckSource[] = [];
  for (const b of Array.isArray(s.basedOn) ? (s.basedOn as Record<string, unknown>[]) : []) {
    const text = str(b?.text, 300);
    const link = httpUrl(b?.url);
    if (text) basedOn.push(link ? { text, url: link } : { text });
  }

  const today = shot(s.today, n, "today");
  const mock = shot(s.mock, n, "mock");
  const rule = Number.isInteger(s.rule) && (s.rule as number) > 0 ? (s.rule as number) : undefined;
  const howToTell = str(s.howToTell) ?? undefined;
  const route = typeof s.route === "string" && /^\/[\w\-./[\]]*$/.test(s.route) ? s.route : undefined;
  const kind = KINDS.find((k) => k === s.kind);
  return {
    issue: n,
    title,
    url,
    why,
    gains: s.gains as Gains,
    basedOn,
    options,
    ...(howToTell ? { howToTell } : {}),
    ...(rule ? { rule } : {}),
    ...(route ? { route } : {}),
    ...(kind ? { kind } : {}),
    ...(today ? { today: `${imageBase}/${today}` } : {}),
    ...(mock ? { mock: `${imageBase}/${mock}` } : {}),
  };
}

/** A deck from its JSON. Bad sections are dropped; a deck that is not one at all is null. */
export function parseDeck(raw: unknown, base: string): Deck | null {
  const d = (raw ?? {}) as Record<string, unknown>;
  const id = typeof d.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.id) ? d.id : null;
  if (!id || !Array.isArray(d.sections)) return null;
  const imageBase = `${base}/decks/${id}`;
  const sections = d.sections.map((s) => parseSection(s, imageBase)).filter((s): s is DeckSection => !!s);
  const waiting = Number.isInteger(d.waiting) && (d.waiting as number) > 0 ? (d.waiting as number) : 0;
  return { id, createdAt: typeof d.createdAt === "string" ? d.createdAt : "", waiting, sections };
}

async function getJson(url: string, fetchFn: FetchFn): Promise<{ ok: true; body: unknown } | { ok: false; missing: boolean }> {
  try {
    const res = await fetchFn(url, { cache: "no-store" });
    if (!res.ok) return { ok: false, missing: res.status === 404 };
    return { ok: true, body: await res.json() };
  } catch {
    return { ok: false, missing: false };
  }
}

/** The latest deck. "none" when no deck was ever made. */
export async function loadDeck(env: Env = process.env, fetchFn: FetchFn = fetch): Promise<DeckLoad> {
  const base = deckBase(env);
  const latest = await getJson(`${base}/latest.json`, fetchFn);
  if (!latest.ok) return latest.missing ? { status: "none" } : { status: "error" };
  const id = (latest.body as { id?: unknown })?.id;
  if (typeof id !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(id)) return { status: "error" };
  const body = await getJson(`${base}/decks/${id}/deck.json`, fetchFn);
  const deck = body.ok ? parseDeck(body.body, base) : null;
  return deck ? { status: "ok", deck } : { status: "error" };
}

const pickId = (deck: string, issue: number) => `${deck}_${issue}`;

/** Picks made in this deck, by issue number. */
export async function loadPicks(db: Db, deck: string): Promise<Record<number, Pick>> {
  const rows = await db.repo<Pick>(PICKS).list({ where: [{ field: "deck", op: "==", value: deck }] });
  return Object.fromEntries(rows.map((p) => [p.issue, p]));
}

/** An option, an answer in words or "no" is a decision (it can still change until the build starts); "later" is not. */
export const isFinal = (p: Pick | undefined) => p?.pick === "option" || p?.pick === "text" || p?.pick === "no";

// ---- Filters ------------------------------------------------------------------

export const KINDS: readonly Kind[] = ["design", "ux", "dev", "other"];
export const KIND_TEXT: Record<Kind, string> = { design: "עיצוב", ux: "שימוש", dev: "טכני", other: "אחר" };

export type Status = "open" | "later" | "decided" | "no";
export const STATUSES: readonly Status[] = ["open", "later", "decided", "no"];
export const STATUS_TEXT: Record<Status, string> = { open: "מחכות", later: "אחר כך", decided: "הוחלט", no: "לא לבנות" };

export type Place = "home" | "office" | "kitchen" | "service" | "smart" | "settings" | "other" | "none";
export const PLACES: readonly Place[] = ["home", "office", "kitchen", "service", "smart", "settings", "other", "none"];
export const PLACE_TEXT: Record<Place, string> = {
  home: "מסך הבית",
  office: "משרד",
  kitchen: "מטבח",
  service: "שירות",
  smart: "בית חכם",
  settings: "ניהול",
  other: "אחר",
  none: "בלי מסך",
};
const FOLDER_PLACE: Record<string, Place> = {
  expenses: "office",
  inventory: "kitchen",
  meals: "kitchen",
  chores: "service",
  projects: "service",
  "house-book": "service",
  "smart-home": "smart",
  media: "smart",
  settings: "settings",
};

/** Where a proposal's status filter puts it. No pick yet is "open". */
export function statusOf(pick: Pick | undefined): Status {
  if (!pick) return "open";
  if (pick.pick === "later") return "later";
  if (pick.pick === "no") return "no";
  return "decided";
}

/** The page a proposal changes, from its route. A proposal with no picture changes no screen. */
export function placeOf(section: DeckSection): Place {
  if (!section.route) return "none";
  if (section.route === "/") return "home";
  return FOLDER_PLACE[section.route.split("/")[1]] ?? "other";
}

/** Decks made before types were added have none: they count as "other". */
export const kindOf = (section: DeckSection): Kind => section.kind ?? "other";

export type DeckFilter = { status: Status; kind?: Kind; place?: Place };

const pickOne = <T extends string>(all: readonly T[], v: unknown): T | undefined =>
  all.find((x) => x === (Array.isArray(v) ? v[0] : v));

/** The filter from the page's query (?status=&kind=&page=). Anything unknown is dropped. */
export function parseFilter(query: Record<string, string | string[] | undefined>): DeckFilter {
  const kind = pickOne(KINDS, query.kind);
  const place = pickOne(PLACES, query.page);
  return { status: pickOne(STATUSES, query.status) ?? "open", ...(kind ? { kind } : {}), ...(place ? { place } : {}) };
}

/** The query for a filter, without the defaults: "" for "waiting, everything". */
export function filterQuery(f: DeckFilter): string {
  const q = new URLSearchParams();
  if (f.status !== "open") q.set("status", f.status);
  if (f.kind) q.set("kind", f.kind);
  if (f.place) q.set("page", f.place);
  const s = q.toString();
  return s ? `?${s}` : "";
}

export function matches(section: DeckSection, pick: Pick | undefined, f: DeckFilter): boolean {
  return (
    statusOf(pick) === f.status &&
    (!f.kind || kindOf(section) === f.kind) &&
    (!f.place || placeOf(section) === f.place)
  );
}

/**
 * The type and page chips worth showing: values found among the sections in the chosen
 * status (in a fixed order), plus the one already chosen. A row with one value is no choice.
 */
export function filterChoices(deck: Deck, picks: Record<number, Pick>, f: DeckFilter): { kinds: Kind[]; places: Place[] } {
  const inStatus = deck.sections.filter((s) => statusOf(picks[s.issue]) === f.status);
  const kinds = KINDS.filter((k) => k === f.kind || inStatus.some((s) => kindOf(s) === k));
  const places = PLACES.filter((p) => p === f.place || inStatus.some((s) => placeOf(s) === p));
  return { kinds: kinds.length > 1 || f.kind ? kinds : [], places: places.length > 1 || f.place ? places : [] };
}

/** "3 מחכות להחלטה", "הכול הוחלט". */
export function openText(deck: Deck, picks: Record<number, Pick>): string {
  const states = deck.sections.map((s) => statusOf(picks[s.issue]));
  const open = states.filter((s) => s === "open").length;
  if (open === 0) return states.includes("later") ? "אין מחכות להחלטה" : "הכול הוחלט";
  return open === 1 ? "אחת מחכה להחלטה" : `${open} מחכות להחלטה`;
}

/** What the page says about a pick. */
export function pickText(section: DeckSection, pick: Pick | undefined): string {
  if (!pick) return "";
  if (pick.pick === "no") return "נסגר. לא נבנה.";
  if (pick.pick === "later") return "נשאר לחבילה הבאה";
  if (pick.pick === "text") return "נשלחה תשובה במילים. נכנס לתור הבנייה.";
  const o = section.options.find((x) => x.key === pick.option);
  return `נבחרה אפשרות ${LETTERS[pick.option ?? ""] ?? ""}${o ? `: ${o.text}` : ""}. נכנס לתור הבנייה.`;
}

export type DecideInput = { deck: string; issue: number; pick: string; option?: string; text?: string };
export type DecideResult = { ok: true } | { ok: false; error: string };

const ghHeaders = (token: string) => ({
  authorization: `Bearer ${token}`,
  accept: "application/vnd.github+json",
  "x-github-api-version": "2022-11-28",
  "user-agent": "home-app",
});

/** Has the dev agent started building this issue (`agent:build`)? null when GitHub can't say. */
export async function buildStarted(env: Env, fetchFn: FetchFn, issue: number): Promise<boolean | null> {
  const token = set(env.GITHUB_DISPATCH_TOKEN);
  const base = env.GITHUB_API_BASE || "https://api.github.com";
  try {
    const res = await fetchFn(`${base}/repos/${REPO}/issues/${issue}`, {
      headers: token ? ghHeaders(token) : { accept: "application/vnd.github+json", "user-agent": "home-app" },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const body = (await res.json()) as { labels?: ({ name?: string } | string)[] };
    return (body.labels ?? []).some((l) => (typeof l === "string" ? l : l?.name) === "agent:build");
  } catch {
    return null;
  }
}

async function dispatch(env: Env, fetchFn: FetchFn, decision: object): Promise<boolean> {
  const token = set(env.GITHUB_DISPATCH_TOKEN);
  if (!token) return false;
  const base = env.GITHUB_API_BASE || "https://api.github.com";
  try {
    const res = await fetchFn(`${base}/repos/${REPO}/actions/workflows/${QUEUE_WORKFLOW}/dispatches`, {
      method: "POST",
      headers: { ...ghHeaders(token), "content-type": "application/json" },
      body: JSON.stringify({ ref: "main", inputs: { decision: JSON.stringify(decision) } }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Record a pick and send it to the build queue. Checks it against the live deck, so
 * only a real option of a real section can be sent. A pick can change until the build
 * starts. A first "later" stays here only.
 */
export async function decide(
  db: Db,
  email: string,
  input: DecideInput,
  env: Env = process.env,
  fetchFn: FetchFn = fetch,
  now: Date = new Date(),
): Promise<DecideResult> {
  const loaded = await loadDeck(env, fetchFn);
  if (loaded.status !== "ok") return { ok: false, error: DECIDE_ERRORS.failed };
  const deck = loaded.deck;
  const section = deck.id === input.deck ? deck.sections.find((s) => s.issue === input.issue) : undefined;
  if (!section) return { ok: false, error: DECIDE_ERRORS.gone };
  if (!["option", "text", "no", "later"].includes(input.pick)) return { ok: false, error: DECIDE_ERRORS.failed };
  const pick = input.pick as PickKind;
  const option = pick === "option" ? section.options.find((o) => o.key === input.option) : undefined;
  if (pick === "option" && !option) return { ok: false, error: DECIDE_ERRORS.failed };
  const text = pick === "text" ? (input.text ?? "").replace(/\r\n?/g, "\n").trim().slice(0, TEXT_MAX) : undefined;
  if (pick === "text" && !text) return { ok: false, error: DECIDE_ERRORS.empty };

  const repo = db.repo<Pick>(PICKS);
  const id = pickId(deck.id, section.issue);
  const before = await repo.get(id);
  if (before && before.pick === pick && before.option === option?.key && before.text === text) return { ok: true };
  // A decision can change until the build starts (owner decision 2026-12-12).
  if (isFinal(before)) {
    const started = await buildStarted(env, fetchFn, section.issue);
    if (started === null) return { ok: false, error: DECIDE_ERRORS.failed };
    if (started) return { ok: false, error: DECIDE_ERRORS.started };
  }

  // A first "later" changes nothing on GitHub; a "later" after a decision undoes it.
  if (pick !== "later" || isFinal(before)) {
    const sent = await dispatch(env, fetchFn, {
      issue: section.issue,
      pick,
      ...(option ? { option: `${option.key}. ${option.text}` } : {}),
      ...(text ? { text } : {}),
      ...(section.rule ? { rule: section.rule } : {}),
      deck: deck.id,
    });
    if (!sent) return { ok: false, error: DECIDE_ERRORS.failed };
  }
  await repo.set(id, {
    deck: deck.id,
    issue: section.issue,
    pick,
    ...(option ? { option: option.key } : {}),
    ...(text ? { text } : {}),
    at: now.toISOString(),
    by: email,
  });
  return { ok: true };
}
