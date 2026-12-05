import { recordEvent, type Action, type Change } from "@/lib/audit";
import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";

/** One settings event, only when we know who did it (an email). */
export async function logSetting(
  db: Db,
  actor: string,
  action: Action,
  entityId: string,
  label: string,
  changes: Change[] = [],
  now: Date = new Date(),
): Promise<void> {
  if (!actor) return;
  await recordEvent(db, { section: "settings", action, entityId, label, changes, actor, source: "ידני" }, now);
}

const NONE = "—";

/** One event per category whose monthly budget changed. Amounts are agorot. */
export async function logBudgets(
  db: Db,
  actor: string,
  before: Partial<Record<string, number>>,
  after: Partial<Record<string, number>>,
  now: Date = new Date(),
): Promise<void> {
  const show = (v: number | undefined) => (v === undefined ? NONE : formatShekel(v));
  const categories = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort((a, b) => a.localeCompare(b, "he"));
  for (const category of categories) {
    if (before[category] === after[category]) continue;
    const action: Action = before[category] === undefined ? "add" : after[category] === undefined ? "delete" : "edit";
    await logSetting(db, actor, action, `budget-${category}`, `תקציב · ${category}`, [{ field: "budget", from: show(before[category]), to: show(after[category]) }], now);
  }
}

type StoreFields = {
  name: string;
  kind: string;
  website: string;
  note: string;
  categories: readonly string[];
  isProjectDefault: boolean;
  senders: readonly string[];
};

/** Before -> after for a store edit. */
export function storeChanges(before: StoreFields, after: StoreFields): Change[] {
  const out: Change[] = [];
  const diff = (field: string, from: string, to: string) => {
    if (from !== to) out.push({ field, from, to });
  };
  const list = (v: readonly string[]) => (v.length === 0 ? NONE : v.join(", "));
  diff("name", before.name, after.name);
  diff("kind", before.kind, after.kind);
  diff("website", before.website || NONE, after.website || NONE);
  diff("note", before.note || NONE, after.note || NONE);
  diff("categories", list(before.categories), list(after.categories));
  diff("projectDefault", before.isProjectDefault ? "כן" : "לא", after.isProjectDefault ? "כן" : "לא");
  diff("senders", list(before.senders), list(after.senders));
  return out;
}

const storeLabel = (name: string) => `חנות · ${name}`;

export const logStoreAdded = (db: Db, actor: string, store: { id: string; name: string }, now?: Date) =>
  logSetting(db, actor, "add", store.id, storeLabel(store.name), [], now);

export const logStoreDeleted = (db: Db, actor: string, store: { id: string; name: string }, now?: Date) =>
  logSetting(db, actor, "delete", store.id, storeLabel(store.name), [], now);

export async function logStoreEdited(db: Db, actor: string, id: string, before: StoreFields, after: StoreFields, now?: Date): Promise<void> {
  const changes = storeChanges(before, after);
  if (changes.length > 0) await logSetting(db, actor, "edit", id, storeLabel(after.name), changes, now);
}

type Days = { soonDays: number; windowDays: number };

/** The two inventory numbers that changed. */
export async function logDays(db: Db, actor: string, before: Days, after: Days, now?: Date): Promise<void> {
  const changes: Change[] = [];
  for (const field of ["soonDays", "windowDays"] as const) {
    if (before[field] !== after[field]) changes.push({ field, from: String(before[field]), to: String(after[field]) });
  }
  if (changes.length > 0) await logSetting(db, actor, "edit", "inventory-days", "הגדרות מלאי", changes, now);
}

export async function logRiseupAccount(db: Db, actor: string, from: string, to: string, now?: Date): Promise<void> {
  if (from !== to) await logSetting(db, actor, "edit", "riseup-account", "רייזאפ", [{ field: "account", from, to }], now);
}

/** A person's name in the app changed. Names only, no email in the label. */
export async function logDisplayName(db: Db, actor: string, entityId: string, from: string, to: string, now?: Date): Promise<void> {
  if (from !== to) await logSetting(db, actor, "edit", `person-${entityId}`, "שם באפליקציה", [{ field: "displayName", from, to }], now);
}

/** Only "connected" / "disconnected", never the token or the address. */
export const logGmail = (db: Db, actor: string, connected: boolean, now?: Date) =>
  logSetting(
    db,
    actor,
    connected ? "connect" : "disconnect",
    "gmail",
    "Gmail",
    [{ field: "connection", from: connected ? "מנותק" : "מחובר", to: connected ? "מחובר" : "מנותק" }],
    now,
  );
