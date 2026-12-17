// Daily product decision deck (PRODUCT.md, "How the product changes").
// Once a day: every open proposal (build-queue toAsk()) becomes one deck section with
// why / who gains / based on / options / pictures. The deck is written to the
// `decision-deck` branch as JSON + screenshots; the app shows it at /settings/decisions
// and Edo picks there. Telegram gets one message with the link, and only on a day with
// at least one proposal that no earlier deck showed.
//
// Steps (run by .github/workflows/decision-deck.yml):
//   plan     -> is there anything new? which issues still miss parts (the agent fills those)
//   assemble -> deck.json + shots.json (what Playwright should screenshot)
//   publish  -> copy into the branch checkout, update seen.json, prune old decks
// Pure logic is exported for tests.
import { execFileSync } from "node:child_process";
import { appendFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { toAsk } from "./build-queue.mjs";

/** How many incomplete proposals the agent fills in per run. */
export const FILL_PER_RUN = 8;
/** Decks older than this are removed from the branch (git history keeps them). */
export const KEEP_DAYS = 30;

const LABELS = {
  title: /^title$/,
  why: /^why$/,
  gains: /^who gains$/,
  basedOn: /^based on$/,
  options: /^options$/,
  picture: /^picture$/,
  route: /^route$/,
  target: /^mock target$/,
  howToTell: /^how to tell it worked$/,
  rule: /^rule$/,
};

const INLINE = new Set(["route", "target"]);

/** A field heading line: `**Why:** text`, `## Why`, `Why: text`. Returns [key, rest] or null. */
export function heading(line) {
  const m =
    /^\s*#{1,4}\s+\**([A-Za-z][A-Za-z ]{1,30}?)\**\s*:?\s*()$/.exec(line) ??
    /^\s*(?:\*\*)?([A-Za-z][A-Za-z ]{1,30}?)(?::\*\*|\*\*:|:)\s*(.*)$/.exec(line);
  if (!m) return null;
  const name = m[1].trim().toLowerCase();
  const key = Object.keys(LABELS).find((k) => LABELS[k].test(name));
  return key ? [key, m[2].trim()] : null;
}

/** Splits an issue body into its known fields. Fenced blocks stay inside their field. */
export function fields(body) {
  const out = {};
  let key = null;
  let fenced = false;
  for (const line of (body ?? "").replace(/\r/g, "").split("\n")) {
    if (/^\s*```/.test(line)) fenced = !fenced;
    const h = !fenced && !/^\s*```/.test(line) ? heading(line) : null;
    if (h && INLINE.has(h[0])) {
      // One-line values inside the Picture field: they don't end it.
      out[h[0]] = [h[1]];
      continue;
    }
    if (h) {
      key = h[0];
      out[key] = h[1] ? [h[1]] : [];
      continue;
    }
    if (key) out[key].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join("\n").trim()]));
}

const listItems = (text) =>
  (text ?? "")
    .split("\n")
    .map((l) => /^\s*(?:[-*]|\d+[.)])\s+(.+)$/.exec(l)?.[1]?.trim())
    .filter(Boolean);

const RECOMMENDED = /\s*\((?:recommended|מומלץ)\)\s*|\s*[-–]\s*recommended\s*$|^\s*recommended:\s*/i;

/** Options as [{ key: "A", text, recommended }]. A leading "A:" / "Option B)" is dropped. */
export function options(text) {
  return listItems(text).map((item, i) => {
    const recommended = RECOMMENDED.test(item) || /\*\*recommended\*\*/i.test(item);
    const clean = item
      .replace(/\*\*recommended\*\*/i, "")
      .replace(RECOMMENDED, " ")
      .replace(/^(?:option\s+)?[A-Ea-e](?:[.):]|\s*[-–])\s*/i, "")
      .replace(/^\*\*(.+?)\*\*\s*[:.-]?\s*/, "$1: ")
      .trim();
    return { key: String.fromCharCode(65 + i), text: clean, recommended };
  });
}

const URL_RE = /https?:\/\/[^\s)<>\]]+/;

/** Based-on lines as [{ text, url? }]. `[name](url)` keeps the name. */
export function sources(text) {
  return listItems(text).map((item) => {
    const md = /\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/.exec(item);
    if (md) {
      const rest = item.replace(md[0], "").replace(/^[\s:–-]+|[\s:–-]+$/g, "");
      return { text: rest ? `${md[1]}: ${rest}` : md[1], url: md[2] };
    }
    const url = URL_RE.exec(item)?.[0];
    const rest = item.replace(url ?? "", "").replace(/^[\s:–-]+|[\s:–-]+$/g, "");
    return url ? { text: rest || url, url } : { text: item };
  });
}

/** "edo" | "dafna" | "both" | null. */
export function gains(text) {
  const t = (text ?? "").toLowerCase();
  const edo = /\bedo\b|אדו|עדו/.test(t);
  const dafna = /dafna|דפנה/.test(t);
  if (/\bboth\b|שניהם|שנינו/.test(t) || (edo && dafna)) return "both";
  if (edo) return "edo";
  if (dafna) return "dafna";
  return null;
}

/** The mock: first ```html block in the Picture field, scripts removed. */
export function mockHtml(picture) {
  const m = /```html[^\n]*\n([\s\S]*?)```/.exec(picture ?? "");
  return m ? m[1].replace(/<script[\s\S]*?<\/script>/gi, "").trim() : "";
}

/** In-app path for the "today" screenshot. */
export function route(f) {
  const own = /^\/[\w\-./[\]]*$/.exec((f.route ?? "").split(/\s/)[0])?.[0];
  if (own) return own;
  const inPicture = /^\s*route:\s*(\/[\w\-./[\]]*)/im.exec(f.picture ?? "");
  return inPicture?.[1] ?? null;
}

/** The proposal's type for the deck's filter, from its labels: design, ux, dev or other. */
export function kind(issue) {
  const names = (issue.labels ?? []).map((l) => (typeof l === "string" ? l : l?.name));
  return ["design", "ux", "dev"].find((k) => names.includes(k)) ?? "other";
}

const noPicture = (picture) => /^\s*(none|no visible change|אין)\b/i.test(picture ?? "");

/**
 * One deck section from an issue, or { missing: [...] } naming what is not there.
 * Needed: why, who gains, based on (with a link), 2+ options with one recommended, and a
 * picture (route + mock) unless the Picture field says "none" (no visible change).
 */
export function parseProposal(issue) {
  const f = fields(issue.body);
  const opts = options(f.options);
  const based = sources(f.basedOn);
  const who = gains(f.gains ?? f.why);
  const path = route(f);
  const mock = mockHtml(f.picture);
  const none = noPicture(f.picture);

  const missing = [];
  if (!f.why) missing.push("why");
  if (!who) missing.push("who gains");
  if (!based.some((s) => s.url)) missing.push("based on (with links)");
  if (opts.length < 2) missing.push("options (2 or more)");
  else if (!opts.some((o) => o.recommended)) missing.push("a recommended option");
  if (!none && (!path || !mock)) missing.push("picture (route + mock)");
  if (missing.length) return { missing };

  const rule = Number(/\d+/.exec(f.rule ?? "")?.[0]) || undefined;
  return {
    issue: issue.number,
    title: (f.title ?? "").split("\n")[0].trim() || issue.title,
    url: issue.url,
    why: f.why.replace(/\n{3,}/g, "\n\n"),
    gains: who,
    basedOn: based,
    options: opts,
    howToTell: f.howToTell || undefined,
    rule,
    kind: kind(issue),
    route: none ? undefined : path,
    mock: none ? undefined : { target: (f.target ?? "").split("\n")[0].trim() || "main", html: mock },
  };
}

/** Deck id: the date in Israel, YYYY-MM-DD. */
export function deckId(now) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem" }).format(now);
}

/** Open proposals not in any earlier deck. */
export const fresh = (issues, seen) => toAsk(issues).filter((i) => !seen[i.number]);

/** Plan: anything new, and which incomplete ones the agent should fill (oldest first). */
export function plan(issues, seen) {
  const asked = toAsk(issues);
  const needs = asked.filter((i) => "missing" in parseProposal(i)).slice(0, FILL_PER_RUN);
  return { send: fresh(issues, seen).length > 0, needs: needs.map((i) => i.number) };
}

/**
 * The deck from the open proposals. Complete ones become sections; the rest are counted
 * as `waiting`. Returns { deck, shots }: shots tell Playwright what to capture.
 */
export function assemble(issues, now) {
  const sections = [];
  let waiting = 0;
  for (const i of toAsk(issues)) {
    const p = parseProposal(i);
    if ("missing" in p) waiting += 1;
    else sections.push(p);
  }
  const shots = sections
    .filter((s) => s.route)
    .map((s) => ({ issue: s.issue, route: s.route, target: s.mock.target, html: s.mock.html }));
  const deck = {
    version: 1,
    id: deckId(now),
    createdAt: now.toISOString(),
    waiting,
    sections: sections.map(({ mock, ...s }) => ({ ...s, picture: Boolean(mock) })),
  };
  return { deck, shots };
}

/** Screenshot file names Playwright writes for a section. */
export const shotNames = (issue) => ({ today: `${issue}-today.png`, mock: `${issue}-mock.png` });

/** Adds the screenshot names that exist, drops the internal flag. */
export function withShots(deck, has) {
  return {
    ...deck,
    sections: deck.sections.map(({ picture, ...s }) => {
      const n = shotNames(s.issue);
      return {
        ...s,
        ...(picture && has(n.today) ? { today: n.today } : {}),
        ...(picture && has(n.mock) ? { mock: n.mock } : {}),
      };
    }),
  };
}

/** Sections no earlier deck showed. Only these make a new deck worth sending. */
export const newSections = (deck, seen) => deck.sections.filter((s) => !seen[s.issue]);

/** seen.json after this deck: first deck date per issue, closed ones dropped. */
export function nextSeen(seen, deck, openNumbers) {
  const out = {};
  for (const [n, day] of Object.entries(seen)) if (openNumbers.includes(Number(n))) out[n] = day;
  for (const s of deck.sections) out[s.issue] ??= deck.id;
  return out;
}

/** Deck folders (YYYY-MM-DD) older than KEEP_DAYS. */
export function oldDecks(names, now) {
  const cutoff = deckId(new Date(now.getTime() - KEEP_DAYS * 86_400_000));
  return names.filter((n) => /^\d{4}-\d{2}-\d{2}$/.test(n) && n < cutoff);
}

/** The Telegram text: one line and the link. */
export function message(deck, count, appUrl) {
  const n = deck.sections.length;
  const head = n === 1 ? "החלטה אחת על האפליקציה מחכה לך" : `${n} החלטות על האפליקציה מחכות לך`;
  const extra = count < n ? ` (${count} חדשות)` : "";
  return `${head}${extra}\n${appUrl}/settings/decisions`;
}

// ---- I/O ----------------------------------------------------------------------

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" });
const openIssues = () =>
  JSON.parse(gh("issue", "list", "--state", "open", "--limit", "200", "--json", "number,title,body,labels,url,author"));
const readJson = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : fallback);
const output = (pairs) => {
  const lines = Object.entries(pairs).map(([k, v]) => `${k}=${v}`).join("\n");
  console.log(lines);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${lines}\n`);
};
const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};

function main() {
  const cmd = process.argv[2];
  const work = arg("work") ?? "deck-work";
  const branch = arg("branch") ?? "deck-branch";
  const seen = readJson(join(branch, "seen.json"), {});

  if (cmd === "plan") {
    const p = plan(openIssues(), seen);
    return output({ send: p.send, needs: p.needs.join(" ") });
  }
  if (cmd === "assemble") {
    const { deck, shots } = assemble(openIssues(), new Date());
    mkdirSync(join(work, "shots"), { recursive: true });
    writeFileSync(join(work, "deck.json"), JSON.stringify(deck, null, 2));
    writeFileSync(join(work, "shots.json"), JSON.stringify(shots, null, 2));
    return output({ sections: deck.sections.length, new: newSections(deck, seen).length, shots: shots.length });
  }
  if (cmd === "publish") {
    const shotsDir = join(work, "shots");
    const has = (name) => existsSync(join(shotsDir, name));
    const deck = withShots(readJson(join(work, "deck.json"), null), has);
    const count = newSections(deck, seen).length;
    if (!count) return output({ sent: false });

    const dir = join(branch, "decks", deck.id);
    rmSync(dir, { recursive: true, force: true });
    mkdirSync(dir, { recursive: true });
    for (const s of deck.sections) for (const f of [s.today, s.mock].filter(Boolean)) cpSync(join(shotsDir, f), join(dir, f));
    writeFileSync(join(dir, "deck.json"), JSON.stringify(deck, null, 2));
    writeFileSync(join(branch, "latest.json"), JSON.stringify({ id: deck.id }, null, 2));
    const open = openIssues().map((i) => i.number);
    writeFileSync(join(branch, "seen.json"), JSON.stringify(nextSeen(seen, deck, open), null, 2));
    const decks = join(branch, "decks");
    for (const old of oldDecks(readdirSync(decks), new Date())) rmSync(join(decks, old), { recursive: true });

    const text = message(deck, count, process.env.APP_URL ?? "");
    writeFileSync(join(work, "message.txt"), text);
    return output({ sent: true, id: deck.id, count });
  }
  throw new Error(`usage: decision-deck.mjs plan|assemble|publish [--work dir] [--branch dir]`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
