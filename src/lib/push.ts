import { createHash } from "node:crypto";
import type { Db } from "@/lib/db";

/** The four things we may tell a person about. */
export const PUSH_TYPES = ["low", "bank", "connection", "chore", "bill"] as const;
export type PushType = (typeof PUSH_TYPES)[number];

export const PUSH_LABELS: Record<PushType, { title: string; hint: string }> = {
  low: { title: "משהו עומד להיגמר", hint: "מוצר שנגמר בקרוב לפי הקצב שלמדנו" },
  bank: { title: "תנועות מהבנק לאישור", hint: "הודעה אחת ביום, כשיש תנועות חדשות" },
  connection: { title: "חיבור שנפל", hint: "רייזאפ או מייל שלך שצריך לחבר מחדש" },
  chore: { title: "מטלה להיום", hint: "תזכורת בערב, אם משהו עוד לא סומן" },
  bill: { title: "חשבון שלא הגיע", hint: "חשבון קבוע שעוד לא הגיע ביום הרגיל שלו" },
};

export const isPushType = (value: unknown): value is PushType => PUSH_TYPES.includes(value as PushType);

export type PushPrefs = Record<PushType, boolean>;

/** Everything is on until a person turns it off. */
export const DEFAULT_PREFS: PushPrefs = { low: true, bank: true, connection: true, chore: true, bill: true };

/** What the browser gives us when a person allows notifications. */
export type PushKeys = { endpoint: string; p256dh: string; auth: string };
export type PushSub = PushKeys & { id: string; email: string; createdAt: string };

const SUBS = "push-subs";
const PREFS = "push-prefs";
const MAX_FIELD = 600;
/** More than this per person is junk. */
export const MAX_SUBS_PER_PERSON = 10;

const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

/** A browser PushSubscription (as JSON) with an https endpoint and both keys. Anything else is undefined. */
export function parseSubscription(raw: unknown): PushKeys | undefined {
  const o = (raw ?? {}) as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } };
  const endpoint = text(o.endpoint);
  const p256dh = text(o.keys?.p256dh);
  const auth = text(o.keys?.auth);
  if (!endpoint || !p256dh || !auth) return undefined;
  if ([endpoint, p256dh, auth].some((v) => v.length > MAX_FIELD)) return undefined;
  try {
    if (new URL(endpoint).protocol !== "https:") return undefined;
  } catch {
    return undefined;
  }
  return { endpoint, p256dh, auth };
}

/** Same endpoint, same document. */
export const subId = (endpoint: string): string => createHash("sha256").update(endpoint).digest("hex").slice(0, 32);

const subsRepo = (db: Db) => db.repo<PushSub>(SUBS);

export type SubscribeResult = { ok: true } | { ok: false; error: string };

export const SUBSCRIBE_ERROR = "לא הצלחנו להפעיל התראות במכשיר הזה";

/** Remember this phone for this person. A phone that moved to another person moves with it. */
export async function saveSubscription(db: Db, email: string, raw: unknown, now: Date = new Date()): Promise<SubscribeResult> {
  const keys = parseSubscription(raw);
  if (!keys) return { ok: false, error: SUBSCRIBE_ERROR };
  const mine = await listSubs(db, email);
  const id = subId(keys.endpoint);
  if (mine.length >= MAX_SUBS_PER_PERSON && !mine.some((s) => s.id === id)) return { ok: false, error: SUBSCRIBE_ERROR };
  await subsRepo(db).set(id, { email, ...keys, createdAt: now.toISOString() });
  return { ok: true };
}

/** Forget this phone, only when it is this person's. */
export async function removeSubscription(db: Db, email: string, endpoint: string): Promise<void> {
  const id = subId(endpoint.trim());
  const sub = await subsRepo(db).get(id);
  if (sub?.email === email) await subsRepo(db).delete(id);
}

export async function listSubs(db: Db, email: string): Promise<PushSub[]> {
  return subsRepo(db).list({ where: [{ field: "email", op: "==", value: email }] });
}

/** Everyone who has at least one phone, as email -> phones. */
export async function listAllSubs(db: Db): Promise<Map<string, PushSub[]>> {
  const all = await subsRepo(db).list();
  const byEmail = new Map<string, PushSub[]>();
  for (const s of all) byEmail.set(s.email, [...(byEmail.get(s.email) ?? []), s]);
  return byEmail;
}

/** Drop a phone the push service says is gone. */
export async function dropSubscription(db: Db, id: string): Promise<void> {
  await subsRepo(db).delete(id);
}

type PrefsDoc = { id: string } & Partial<PushPrefs>;

/** A person's switches. Missing means on. */
export async function loadPrefs(db: Db, email: string): Promise<PushPrefs> {
  const doc = await db.repo<PrefsDoc>(PREFS).get(email);
  const out = { ...DEFAULT_PREFS };
  for (const t of PUSH_TYPES) if (doc?.[t] === false) out[t] = false;
  return out;
}

/** Turn one type on or off for one person. */
export async function savePref(db: Db, email: string, type: unknown, on: boolean): Promise<boolean> {
  if (!isPushType(type)) return false;
  const repo = db.repo<PrefsDoc>(PREFS);
  if (await repo.get(email)) await repo.update(email, { [type]: on });
  else await repo.set(email, { [type]: on });
  return true;
}

/** Hour (0-23) and day of a moment in Jerusalem. */
export function jerusalemClock(now: Date): { hour: number; day: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jerusalem",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => parts.find((p) => p.type === type)!.value;
  return { hour: Number(get("hour")), day: `${get("year")}-${get("month")}-${get("day")}` };
}

/** No messages from 22:00 to 08:00. */
export const QUIET_FROM = 22;
export const QUIET_TO = 8;

export function isQuietHour(now: Date): boolean {
  const { hour } = jerusalemClock(now);
  return hour >= QUIET_FROM || hour < QUIET_TO;
}

/** The chore reminder goes out from this hour (before the quiet hours start). */
export const CHORE_FROM = 18;

// ---- What was already sent ----

const SENT = "push-sent";
/** Memory of a sent message. After this it may be sent again if the thing is still true. */
export const SENT_KEEP_DAYS = 30;

type Sent = { id: string; at: string };

/** Keys already sent to one person, as a set. */
export async function loadSent(db: Db, email: string, now: Date): Promise<Set<string>> {
  const since = new Date(now.getTime() - SENT_KEEP_DAYS * 86_400_000).toISOString();
  const docs = await db.repo<Sent>(SENT).list({ where: [{ field: "at", op: ">=", value: since }] });
  const prefix = `${email}|`;
  return new Set(docs.filter((d) => d.id.startsWith(prefix)).map((d) => d.id.slice(prefix.length)));
}

export async function markSent(db: Db, email: string, keys: readonly string[], now: Date): Promise<void> {
  const repo = db.repo<Sent>(SENT);
  await Promise.all(keys.map((k) => repo.set(`${email}|${k}`, { at: now.toISOString() })));
}
