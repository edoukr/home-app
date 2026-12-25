import type { Db } from "@/lib/db";
import { dateText } from "@/lib/dates";
import { inboxHref } from "@/lib/nav";
import { countPending } from "@/lib/bank-inbox";
import { todayIso } from "@/lib/expenses";
import { listAccounts } from "@/lib/gmail-accounts";
import { loadRiseupAccount } from "@/lib/riseup-run";
import { loadFirstNames, type User } from "@/lib/users";
import {
  BACKFILL_NOTE,
  COLLECTION,
  MAX_READ,
  SOURCES,
  accountLabel,
  clockText,
  countsText,
  isQuiet,
  loadDetails,
  PENDING_LINK,
  runTimeText,
  sourceText,
  type Detail,
  type RunResult,
  type Source,
  type SyncRun,
} from "@/lib/sync-log";

/** A run that went wrong (a run that is "off" is not a failure). */
export function isFailure(result: RunResult): boolean {
  return result !== "ok" && result !== "off";
}

/** What a failed run means, in plain words. */
export function failText(source: Source, result: RunResult): string {
  if (result === "expired") return source === "riseup" ? "צריך טוקן חדש" : "מנותק";
  if (result === "rate-limited") return "יותר מדי בקשות";
  return "תקלה";
}

export function attemptsText(n: number): string {
  return n === 1 ? "ניסיון אחד" : `${n} ניסיונות`;
}

/** "עדכון אחד בלי חדש", "18 עדכונים בלי חדש". */
export function quietFoldText(n: number): string {
  return n === 1 ? "עדכון אחד בלי חדש" : `${n} עדכונים בלי חדש`;
}

/** "קריאת 60 ימים אחורה · 14 מיילים" for a backfill note; other notes as they are. */
export function noteText(note: string): string {
  const m = new RegExp(`^${BACKFILL_NOTE} \\((\\d+) עד עכשיו\\)$`).exec(note);
  if (!m) return note;
  return `קריאת 60 ימים אחורה · ${m[1] === "1" ? "מייל אחד" : `${m[1]} מיילים`}`;
}

const dayFormat = new Intl.DateTimeFormat("he-IL", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

/** "היום", "אתמול" or "יום שלישי, 2 בדצמבר". */
export function dayHeading(date: string, today: string): string {
  const word = dateText(date, today);
  if (word === "היום" || word === "אתמול") return word;
  const [y, m, d] = date.split("-").map(Number);
  return dayFormat.format(new Date(Date.UTC(y, m - 1, d)));
}

/** "מאז 14:34", "מאז אתמול 20:34" or "מאז 01/12/2026 20:34". No hyphen before digits: it flips in RTL. */
export function fromText(iso: string, now: Date): string {
  const word = dateText(todayIso(new Date(iso)), todayIso(now));
  if (word === "היום") return `מאז ${clockText(iso)}`;
  if (word === "אתמול") return `מאז אתמול ${clockText(iso)}`;
  return `מאז ${word} ${clockText(iso)}`;
}

/** "עכשיו", "לפני 20 דק׳", "לפני שעה", "לפני 5 שעות", else the date and time. */
export function ageText(iso: string, now: Date): string {
  const minutes = Math.max(0, Math.floor((now.getTime() - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "עכשיו";
  if (minutes < 60) return `לפני ${minutes} דק׳`;
  const hours = Math.floor(minutes / 60);
  if (hours === 1) return "לפני שעה";
  if (hours < 24) return `לפני ${hours} שעות`;
  return runTimeText(iso, now);
}

/** What to do about a failure, and where (href is "" when this person cannot do anything). */
export function fixHint(source: Source, result: RunResult, account: string): { text: string; href: string; linkText: string } {
  if (result === "expired" && source === "riseup") {
    return { text: "צריך טוקן חדש ברייזאפ", href: "/settings/riseup", linkText: "לרייזאפ" };
  }
  if (result === "expired") {
    const who = account && account !== "—" ? ` של ${account}` : "";
    return { text: `צריך לחבר מחדש את המייל${who}`, href: "", linkText: "" };
  }
  if (result === "rate-limited") return { text: "נחכה וננסה שוב", href: "", linkText: "" };
  return { text: "ננסה שוב בעדכון הבא", href: "", linkText: "" };
}

/** Failed runs of one connection and one result, in a row. */
export type Streak = {
  key: string;
  source: Source;
  account: string;
  result: RunResult;
  /** Finish time of the oldest and the newest run in the streak. */
  startIso: string;
  endIso: string;
  count: number;
  /** Nothing has worked since. */
  open: boolean;
};

/** One connection per source and person. A run whose person is unknown is grouped by its stored text. */
const connKey = (r: Pick<SyncRun, "source" | "account" | "owner">) => `${r.source}|${r.owner || r.account}`;

/** "14:34–21:34", "21:34" for one run, "אתמול 20:34–09:34" when it spans days. */
export function rangeText(startIso: string, endIso: string, now: Date): string {
  if (startIso === endIso) return clockText(endIso);
  if (todayIso(new Date(startIso)) === todayIso(new Date(endIso))) return `${clockText(startIso)}–${clockText(endIso)}`;
  return `${runTimeText(startIso, now)}–${clockText(endIso)}`;
}

/**
 * Find the failure streaks in runs (newest first).
 * `head` has the newest run of each streak; `rest` has the ids of its older runs.
 */
export function findStreaks(runs: readonly SyncRun[]): { head: Map<string, Streak>; rest: Set<string>; open: Map<string, Streak> } {
  const head = new Map<string, Streak>();
  const rest = new Set<string>();
  const open = new Map<string, Streak>();
  const current = new Map<string, Streak>();
  const seen = new Set<string>();
  for (const run of runs) {
    const key = connKey(run);
    const first = !seen.has(key);
    seen.add(key);
    if (!isFailure(run.result)) {
      current.delete(key);
      continue;
    }
    const streak = current.get(key);
    if (streak && streak.result === run.result) {
      streak.count++;
      streak.startIso = run.finishedAt;
      rest.add(run.id);
      continue;
    }
    const fresh: Streak = {
      key,
      source: run.source,
      account: run.account,
      result: run.result,
      startIso: run.finishedAt,
      endIso: run.finishedAt,
      count: 1,
      open: first,
    };
    current.set(key, fresh);
    head.set(run.id, fresh);
    if (first) open.set(key, fresh);
  }
  return { head, rest, open };
}

export type ConnectionLine = {
  key: string;
  source: Source;
  account: string;
  /** "רייזאפ · עידו" */
  title: string;
  /** "תקין · היום 21:36" or "מנותק מ-14:34 (10 ניסיונות)". */
  text: string;
  failed: boolean;
  /** Finish time of the newest run. */
  lastAt: string;
  /** The open failure, if any. */
  streak?: Streak;
  /** Email of the person the newest run was for, when known. */
  owner?: string;
};

/**
 * Drop runs without an owner when the same source has runs with one.
 * Those are old runs from before runs had an owner. Kept when they are all there is.
 */
export function withoutLeftovers<T extends Pick<SyncRun, "source" | "account">>(runs: readonly T[]): T[] {
  const owned = new Set(runs.filter((r) => r.account).map((r) => r.source));
  return runs.filter((r) => r.account || !owned.has(r.source));
}

/** One line per connection and account, failing ones first. `runs` is newest first. */
export function buildConnections(all: readonly SyncRun[], now: Date): ConnectionLine[] {
  const runs = withoutLeftovers(all);
  const { open } = findStreaks(runs);
  const lines = new Map<string, ConnectionLine>();
  for (const run of runs) {
    const key = connKey(run);
    if (lines.has(key)) continue;
    const streak = open.get(key);
    const text = streak
      ? `${failText(run.source, streak.result)} ${fromText(streak.startIso, now)} (${attemptsText(streak.count)})`
      : run.result === "off"
        ? "כבוי"
        : `תקין · ${runTimeText(run.finishedAt, now)}`;
    lines.set(key, {
      key,
      source: run.source,
      account: run.account,
      title: sourceText(run.source, run.account),
      text,
      failed: !!streak,
      lastAt: run.finishedAt,
      streak,
      owner: run.owner,
    });
  }
  return [...lines.values()].sort((a, b) => Number(b.failed) - Number(a.failed) || a.title.localeCompare(b.title, "he"));
}

export type HistoryRow =
  | { kind: "run"; id: string; time: string; title: string; text: string; manual: boolean; note: string; inboxHref: string; details: Detail[] }
  | { kind: "quiet"; id: string; title: string; text: string }
  | { kind: "failure"; id: string; title: string; text: string; open: boolean; hint: string; href: string; linkText: string };

/**
 * Whether the run still has something to approve.
 * A run with details: some row is still pending. An old run without details: it added rows and the inbox is not empty.
 */
export function hasPending(run: Pick<SyncRun, "counts">, details: readonly Detail[] | undefined, pendingTotal: number): boolean {
  if (!run.counts.added) return false;
  if (details?.length) return details.some((d) => d.linkText === PENDING_LINK);
  return pendingTotal > 0;
}

export type DayGroup = { key: string; label: string; rows: HistoryRow[] };

/**
 * Runs (newest first) as day groups.
 * A streak of failures is one row. Quiet runs fold into one row per day and connection.
 */
export function buildDays(
  runs: readonly SyncRun[],
  now: Date,
  details: ReadonlyMap<string, Detail[]> = new Map(),
  pendingTotal = 1,
): DayGroup[] {
  const { head, rest } = findStreaks(runs);
  const today = todayIso(now);
  const days = new Map<string, DayGroup>();
  const folds = new Map<string, { row: Extract<HistoryRow, { kind: "quiet" }>; n: number }>();
  for (const run of runs) {
    if (rest.has(run.id)) continue;
    const date = todayIso(new Date(run.finishedAt));
    let day = days.get(date);
    if (!day) {
      day = { key: date, label: dayHeading(date, today), rows: [] };
      days.set(date, day);
    }
    const title = sourceText(run.source, run.account);
    const streak = head.get(run.id);
    if (streak) {
      const hint = streak.open ? fixHint(streak.source, streak.result, streak.account) : undefined;
      day.rows.push({
        kind: "failure",
        id: run.id,
        title,
        text: `${failText(run.source, streak.result)} · ${rangeText(streak.startIso, streak.endIso, now)} (${attemptsText(streak.count)})`,
        open: streak.open,
        hint: hint?.text ?? "",
        href: hint?.href ?? "",
        linkText: hint?.linkText ?? "",
      });
    } else if (isQuiet(run)) {
      const key = `${date}|${connKey(run)}`;
      const fold = folds.get(key);
      if (fold) {
        fold.n++;
        fold.row.text = quietFoldText(fold.n);
      } else {
        const row: Extract<HistoryRow, { kind: "quiet" }> = { kind: "quiet", id: run.id, title, text: quietFoldText(1) };
        folds.set(key, { row, n: 1 });
        day.rows.push(row);
      }
    } else {
      day.rows.push({
        kind: "run",
        id: run.id,
        time: clockText(run.finishedAt),
        title,
        text: countsText(run.counts) || (run.result === "off" ? "כבוי" : ""),
        manual: run.manual,
        note: noteText(run.note),
        inboxHref: hasPending(run, details.get(run.id), pendingTotal) ? inboxHref("/settings/syncs") : "",
        details: details.get(run.id) ?? [],
      });
    }
  }
  return [...days.values()];
}

export type HistoryView = {
  connections: ConnectionLine[];
  days: DayGroup[];
  filter: Source | "";
  /** Person chips: every account label seen. */
  people: string[];
  /** Selected person label, or "" (all). */
  person: string;
};

/** Valid source from the query string, else "" (all). */
export function parseFilter(raw: string | undefined): Source | "" {
  return SOURCES.find((s) => s === raw) ?? "";
}

/** Person from the query string if some run has it, else "" (all). */
export function parsePerson(raw: string | undefined, people: readonly string[]): string {
  return people.find((p) => p === raw) ?? "";
}

/** What is needed to tell whose an old run is. */
export type OwnerContext = {
  /** Everyone in `users`. */
  users: readonly User[];
  /** Emails of the connected Gmail accounts. */
  gmailAccounts: readonly string[];
  /** Email of the RiseUp token owner, or "". */
  riseupOwner: string;
};

/** Emails of the users whose display name, Google name or Google first name is `name`. */
function usersNamed(name: string, users: readonly User[]): string[] {
  const wanted = name.trim().toLowerCase();
  if (!wanted) return [];
  return users
    .filter((u) => [u.displayName, u.name, u.name.trim().split(/\s+/)[0]].some((n) => (n ?? "").trim().toLowerCase() === wanted))
    .map((u) => u.id);
}

/**
 * Whose a run is, as an email, or "" when that cannot be told.
 * A run with an owner has it. RiseUp has one token, so an old run is the token owner's.
 * An old Gmail run is matched by its stored name, else belongs to the only connected account.
 */
export function ownerOf(run: Pick<SyncRun, "source" | "account" | "owner">, ctx: OwnerContext): string {
  if (run.owner) return run.owner;
  if (run.source === "riseup") return ctx.riseupOwner;
  const named = usersNamed(run.account, ctx.users);
  if (named.length === 1) return named[0];
  return ctx.gmailAccounts.length === 1 ? ctx.gmailAccounts[0] : "";
}

/** The runs with the owner filled in where it can be told. */
export function withOwners(runs: readonly SyncRun[], ctx: OwnerContext): SyncRun[] {
  return runs.map((r) => {
    const owner = ownerOf(r, ctx);
    return owner ? { ...r, owner } : r;
  });
}

/**
 * The newest MAX_READ runs only (no composite index needed).
 * Every run shows its owner's current name, never the stored one, so a rename shows on old runs too.
 */
export async function loadRuns(db: Db): Promise<SyncRun[]> {
  const runs = await db.repo<SyncRun>(COLLECTION).list({ orderBy: { field: "finishedAt", direction: "desc" }, limit: MAX_READ });
  const ctx: OwnerContext = {
    users: await db.repo<User>("users").list(),
    gmailAccounts: (await listAccounts(db)).map((a) => a.id),
    riseupOwner: runs.some((r) => r.source === "riseup" && !r.owner) ? (await loadRiseupAccount(db)).owner : "",
  };
  const owned = withOwners(runs, ctx);
  const names = await loadFirstNames(db, owned.map((r) => r.owner).filter((o): o is string => !!o));
  return owned.map((r) => (r.owner ? { ...r, account: names[r.owner] } : r));
}

/** What /settings/syncs shows. */
export async function loadHistoryView(
  db: Db,
  query: { source?: string; person?: string } = {},
  now: Date = new Date(),
): Promise<HistoryView> {
  const all = withoutLeftovers(await loadRuns(db));
  const filter = parseFilter(query.source);
  const people = [...new Set(all.map((r) => accountLabel(r.account)))].sort((a, b) => a.localeCompare(b, "he"));
  const person = parsePerson(query.person, people);
  const shown = all.filter((r) => (!filter || r.source === filter) && (!person || accountLabel(r.account) === person));
  const details = await loadDetails(db, shown.filter((r) => r.items?.length), now);
  return { connections: buildConnections(shown, now), days: buildDays(shown, now, details, await countPending(db)), filter, people, person };
}

/** The part of a Gmail account record that tells whether a failure is still current. */
export type AccountState = { id: string; status: "ok" | "reauth"; connectedAt: string };

/**
 * Gmail failures end when the person acts: a disconnect removes the account (its line goes),
 * a reconnect after the last failed run makes the line healthy. Other lines are kept as they are.
 */
export function settleGmail(lines: readonly ConnectionLine[], accounts: readonly AccountState[], now: Date): ConnectionLine[] {
  const byId = new Map(accounts.map((a) => [a.id, a]));
  const out: ConnectionLine[] = [];
  for (const line of lines) {
    if (line.source !== "gmail" || !line.streak || !line.owner) {
      out.push(line);
      continue;
    }
    const account = byId.get(line.owner.toLowerCase());
    if (!account) continue;
    if (account.status === "ok" && account.connectedAt > line.streak.endIso) {
      out.push({ ...line, failed: false, streak: undefined, text: "תקין · " + runTimeText(account.connectedAt, now) });
    } else {
      out.push(line);
    }
  }
  return out;
}
