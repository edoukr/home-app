import { listPending, pendingText } from "@/lib/bank-inbox";
import { loadBills, overdueBills } from "@/lib/bills";
import { isPaused, loadPause } from "@/lib/chore-pause";
import { readChores } from "@/lib/chores";
import type { Db } from "@/lib/db";
import { listAccounts } from "@/lib/gmail-accounts";
import { listItems, type Item } from "@/lib/inventory";
import { loadRates, runsOutSoon } from "@/lib/inventory-usage";
import {
  CHORE_FROM,
  dropSubscription,
  isQuietHour,
  jerusalemClock,
  listAllSubs,
  loadPrefs,
  loadSent,
  markSent,
  type PushKeys,
  type PushType,
} from "@/lib/push";
import { loadRiseupState } from "@/lib/riseup";
import { loadRiseupAccount } from "@/lib/riseup-run";
import { loadSettings } from "@/lib/settings";

type Env = Record<string, string | undefined>;

/** "ok" delivered, "gone" the phone is unsubscribed for good, "error" try again later. */
export type SendResult = "ok" | "gone" | "error";
export type Sender = (sub: PushKeys, payload: string) => Promise<SendResult>;

export type Message = {
  type: PushType;
  title: string;
  body: string;
  /** Where a tap goes. */
  url: string;
  /** Remembered after sending, so it is not sent again. */
  keys: string[];
};

const MAX_NAMES = 3;

/** "חלב, ביצים, לחם ועוד 2". */
export function listText(names: readonly string[]): string {
  const shown = names.slice(0, MAX_NAMES).join(", ");
  const rest = names.length - MAX_NAMES;
  return rest > 0 ? `${shown} ועוד ${rest}` : shown;
}

/** One message a day per type: the second one waits for tomorrow. */
const dayKey = (type: PushType, day: string) => `${type}-day:${day}`;

export function lowMessage(items: readonly Item[], sent: ReadonlySet<string>, day: string): Message | undefined {
  const fresh = items.filter((i) => !sent.has(`low:${i.id}`));
  if (fresh.length === 0 || sent.has(dayKey("low", day))) return undefined;
  return {
    type: "low",
    title: "עומד להיגמר",
    body: listText(fresh.map((i) => i.name)),
    url: "/inventory/shopping",
    keys: [...fresh.map((i) => `low:${i.id}`), dayKey("low", day)],
  };
}

export function bankMessage(pendingIds: readonly string[], sent: ReadonlySet<string>, day: string): Message | undefined {
  const fresh = pendingIds.filter((id) => !sent.has(`bank:${id}`));
  if (fresh.length === 0 || sent.has(dayKey("bank", day))) return undefined;
  return {
    type: "bank",
    title: "תנועות מהבנק",
    body: pendingText(pendingIds.length),
    url: "/expenses/inbox",
    keys: [...fresh.map((id) => `bank:${id}`), dayKey("bank", day)],
  };
}

export function choreMessage(names: readonly string[], sent: ReadonlySet<string>, day: string, hour: number): Message | undefined {
  if (names.length === 0 || hour < CHORE_FROM || sent.has(dayKey("chore", day))) return undefined;
  return { type: "chore", title: "עוד לא סימנתם להיום", body: listText(names), url: "/chores", keys: [dayKey("chore", day)] };
}

/** A regular bill that has not come by its usual day. Told once per bill per month, one message a day. */
export function billMessage(names: readonly string[], month: string, sent: ReadonlySet<string>, day: string): Message | undefined {
  const fresh = names.filter((n) => !sent.has(`bill:${month}:${n}`));
  if (fresh.length === 0 || sent.has(dayKey("bill", day))) return undefined;
  return {
    type: "bill",
    title: "חשבון שעוד לא הגיע",
    body: listText(fresh),
    url: "/expenses/bills",
    keys: [...fresh.map((n) => `bill:${month}:${n}`), dayKey("bill", day)],
  };
}

export function connectionMessage(what: "gmail" | "riseup", since: string, sent: ReadonlySet<string>): Message | undefined {
  const key = `conn:${what}:${since}`;
  if (sent.has(key)) return undefined;
  return what === "gmail"
    ? { type: "connection", title: "המייל מנותק", body: "צריך לחבר אותו מחדש כדי לקלוט קבלות", url: "/settings/gmail", keys: [key] }
    : { type: "connection", title: "רייזאפ מנותק", body: "צריך טוקן חדש כדי לקבל תנועות מהבנק", url: "/settings/riseup", keys: [key] };
}

const once = <T>(load: () => Promise<T>): (() => Promise<T>) => {
  let pending: Promise<T> | undefined;
  return () => (pending ??= load());
};

export type NotifyResult = { sent: number; skipped?: "quiet" | "off" | "nobody" };

/**
 * Look at what changed and tell the people who asked to hear about it.
 * Runs after each sync (every 10 minutes). Never at night (22:00-08:00 Jerusalem).
 * Each thing is told once; low, bank, chore and bill at most one message a day each.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept so callers and tests keep their argument order
export async function runNotifications(db: Db, send: Sender | undefined, _env: Env = process.env,now: Date = new Date()): Promise<NotifyResult> {
  if (!send) return { sent: 0, skipped: "off" };
  if (isQuietHour(now)) return { sent: 0, skipped: "quiet" };
  const people = await listAllSubs(db);
  if (people.size === 0) return { sent: 0, skipped: "nobody" };
  const { day, hour } = jerusalemClock(now);

  const lowItems = once(async () => {
    const settings = await loadSettings(db);
    const [items, rates] = await Promise.all([listItems(db), loadRates(db, now, settings.windowDays)]);
    const t = now.getTime();
    return items.filter(
      (i) => i.counted && runsOutSoon(i, rates[i.id], settings.soonDays) && (i.hiddenUntil === null || Date.parse(i.hiddenUntil) <= t),
    );
  });
  const pending = once(async () => (await listPending(db)).map((t) => t.id));
  const undone = once(async () => {
    const paused = isPaused(await loadPause(db, now.getTime()), day);
    const data = await readChores(db, now.getTime(), [], paused);
    return data.today.cards.filter((c) => !c.done).map((c) => c.chore.name);
  });
  const bills = once(async () => overdueBills(await loadBills(db, day), day).map((b) => b.name));
  const riseup = once(async () => ({ state: await loadRiseupState(db), owner: (await loadRiseupAccount(db)).owner }));
  const gmail = once(() => listAccounts(db));

  let sent = 0;
  for (const [email, subs] of people) {
    const [prefs, known] = await Promise.all([loadPrefs(db, email), loadSent(db, email, now)]);
    const messages: (Message | undefined)[] = [];
    if (prefs.low) messages.push(lowMessage(await lowItems(), known, day));
    if (prefs.bank) messages.push(bankMessage(await pending(), known, day));
    if (prefs.chore) messages.push(choreMessage(await undone(), known, day, hour));
    if (prefs.bill) messages.push(billMessage(await bills(), day.slice(0, 7), known, day));
    if (prefs.connection) {
      const r = await riseup();
      if (r.state?.status === "expired" && r.owner === email) messages.push(connectionMessage("riseup", r.state.lastOkAt, known));
      const mine = (await gmail()).find((a) => a.id === email.toLowerCase());
      if (mine?.status === "reauth") messages.push(connectionMessage("gmail", mine.connectedAt, known));
    }
    for (const m of messages) {
      if (!m) continue;
      const payload = JSON.stringify({ title: m.title, body: m.body, url: m.url, tag: m.type });
      let delivered = false;
      for (const sub of subs) {
        const result = await send(sub, payload);
        if (result === "gone") await dropSubscription(db, sub.id);
        delivered ||= result === "ok";
      }
      if (delivered) {
        await markSent(db, email, m.keys, now);
        sent += 1;
      }
    }
  }
  return { sent };
}

export const TEST_PAYLOAD = JSON.stringify({ title: "בית", body: "ההתראות עובדות", url: "/settings/notifications", tag: "test" });

/** "ניסיון": one message to every phone of one person. Returns how many phones got it. */
export async function sendTest(db: Db, send: Sender | undefined, email: string): Promise<number> {
  if (!send) return 0;
  const subs = (await listAllSubs(db)).get(email) ?? [];
  let ok = 0;
  for (const sub of subs) {
    const result = await send(sub, TEST_PAYLOAD);
    if (result === "gone") await dropSubscription(db, sub.id);
    if (result === "ok") ok += 1;
  }
  return ok;
}

/** For the sync routes: notifications must never break a sync. */
export async function notifyAfterSync(db: Db, send: Sender | undefined, env: Env = process.env, now: Date = new Date()): Promise<NotifyResult> {
  try {
    return await runNotifications(db, send, env, now);
  } catch {
    console.error("notify: failed");
    return { sent: 0, skipped: "off" };
  }
}
