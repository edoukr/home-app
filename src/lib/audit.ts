import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso, type Expense, type ExpenseSource } from "@/lib/expenses";
import { dayHeading } from "@/lib/sync-history";
import { clockText } from "@/lib/sync-log";
import { firstName, userName, type User } from "@/lib/users";

export const COLLECTION = "audit";
export const PAGE_SIZE = 50;
/** How many events are read from the database in one go while filtering. */
export const BATCH = 200;

export const SECTIONS = ["expenses", "inventory", "chores", "projects", "settings"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_NAMES: Record<Section, string> = {
  expenses: "הוצאות",
  inventory: "מלאי וקניות",
  chores: "מטלות",
  projects: "פרויקטים",
  settings: "הגדרות",
};

export type Action =
  | "add"
  | "edit"
  | "delete"
  | "quantity"
  | "low"
  | "restock"
  | "list"
  | "unlist"
  | "tick"
  | "untick"
  | "done"
  | "undone"
  | "stage"
  | "connect"
  | "disconnect";
export const ACTION_TEXT: Record<Action, string> = {
  add: "הוספה",
  edit: "שינוי",
  delete: "מחיקה",
  quantity: "שינוי כמות",
  low: "סימון כחסר",
  restock: "חידוש מלאי",
  list: "הוספה לרשימת קניות",
  unlist: "הסרה מרשימת קניות",
  tick: "סימון בקניות",
  untick: "ביטול סימון בקניות",
  done: "סימון כבוצע",
  undone: "ביטול ביצוע",
  stage: "שינוי שלב",
  connect: "חיבור",
  disconnect: "ניתוק",
};
/** What an item looked like when it was deleted, so the full list can still show it. */
export type Snapshot = Record<string, string>;

/** Where a change came from. */
export type Source = "ידני" | "רייזאפ" | "Gmail" | "קבלה";
/** Changes made by saving a receipt photo. */
export const RECEIPT_SOURCE: Source = "קבלה";

export type Change = { field: string; from: string; to: string };

export type AuditEvent = {
  id: string;
  section: Section;
  action: Action;
  entityId: string;
  /** The item, in words ("חלב · ₪45.90"). */
  label: string;
  changes: Change[];
  /** Only on deletes of items: what the item looked like. */
  snapshot?: Snapshot;
  /** The signed-in user's email, or the system source ("רייזאפ"). */
  actor: string;
  source: string;
  /** ISO time. */
  at: string;
};

export type EventInput = {
  section: Section;
  action: Action;
  entityId: string;
  label: string;
  changes?: Change[];
  snapshot?: Snapshot;
  actor: string;
  source: string;
};

const MAX_TEXT = 200;
const clip = (s: string) => (s.length > MAX_TEXT ? `${s.slice(0, MAX_TEXT - 1)}…` : s);

/**
 * Write one event. A failure is logged and never thrown: the user's action must not fail because of the log.
 * Returns true when the event was written.
 */
export async function recordEvent(db: Db, input: EventInput, now: Date = new Date()): Promise<boolean> {
  try {
    await db.repo<AuditEvent>(COLLECTION).create({
      section: input.section,
      action: input.action,
      entityId: input.entityId,
      label: clip(input.label),
      changes: (input.changes ?? []).map((c) => ({ field: c.field, from: clip(c.from), to: clip(c.to) })),
      ...(input.snapshot ? { snapshot: Object.fromEntries(Object.entries(input.snapshot).map(([k, v]) => [k, clip(v)])) } : {}),
      actor: input.actor,
      source: input.source,
      at: now.toISOString(),
    });
    return true;
  } catch (error) {
    console.error("audit: could not write event", error);
    return false;
  }
}

/** Taps on the same thing by the same person within this long are one event. */
export const BATCH_MS = 2 * 60 * 1000;

/**
 * Like `recordEvent` for one noisy change (a quantity tap). If the same person changed the same field
 * of the same item in the last 2 minutes, that event is updated: first "before", latest "after".
 * When the value is back where it started, the event is removed. Never throws.
 */
export async function recordBatched(db: Db, input: EventInput & { changes: [Change] }, now: Date = new Date()): Promise<boolean> {
  try {
    const repo = db.repo<AuditEvent>(COLLECTION);
    const since = new Date(now.getTime() - BATCH_MS).toISOString();
    const recent = await repo.list({ where: [{ field: "at", op: ">=", value: since }], orderBy: { field: "at", direction: "desc" } });
    const [change] = input.changes;
    const same = recent.find(
      (e) =>
        e.section === input.section &&
        e.action === input.action &&
        e.entityId === input.entityId &&
        e.actor === input.actor &&
        e.changes.length === 1 &&
        e.changes[0].field === change.field,
    );
    if (!same) return await recordEvent(db, input, now);
    if (same.changes[0].from === change.to) await repo.delete(same.id);
    else await repo.update(same.id, { label: clip(input.label), changes: [{ field: change.field, from: same.changes[0].from, to: clip(change.to) }], at: now.toISOString() });
    return true;
  } catch (error) {
    console.error("audit: could not write event", error);
    return false;
  }
}

// ---- Expenses ----

/** The source label of an expense. Old ones have no source and count as manual. */
export function sourceName(source: ExpenseSource | undefined): Source {
  if (source === "riseup") return "רייזאפ";
  if (source === "gmail") return "Gmail";
  if (source === "receipt") return RECEIPT_SOURCE;
  return "ידני";
}

export const FIELD_NAMES: Record<string, string> = {
  amount: "סכום",
  category: "קטגוריה",
  date: "תאריך",
  payer: "משלם",
  displayName: "שם",
  note: "הערה",
  name: "שם",
  place: "מקום",
  unit: "יחידה",
  have: "כמות",
  want: "משלימים עד",
  min: "צריך",
  store: "חנות",
  price: "מחיר",
  state: "מצב",
  counted: "ספירה",
  interval: "כל כמה ימים",
  effort: "מאמץ",
  minutes: "דקות",
  weekday: "יום קבוע",
  status: "שלב",
  budget: "תקציב",
  kind: "סוג",
  website: "אתר",
  categories: "קטגוריות",
  projectDefault: "ברירת מחדל לפרויקטים",
  senders: "שולחי מייל",
  soonDays: "ימים להתראה",
  windowDays: "ימים לחישוב",
  account: "חשבון",
  connection: "חיבור",
};

type Fields = Pick<Expense, "amount" | "category" | "date" | "paidBy" | "note">;

/** "חלב · ₪45.90", or the category when there is no note. */
export function expenseLabel(e: Pick<Expense, "amount" | "category" | "note">): string {
  return `${e.note || e.category} · ${formatShekel(e.amount)}`;
}

/** Before -> after for the fields people edit. The payer is kept as an email and shown as a name later. */
export function expenseChanges(before: Fields, after: Fields): Change[] {
  const out: Change[] = [];
  const add = (field: string, from: string, to: string) => {
    if (from !== to) out.push({ field, from, to });
  };
  add("amount", formatShekel(before.amount), formatShekel(after.amount));
  add("category", before.category, after.category);
  add("date", formatDate(before.date), formatDate(after.date));
  add("payer", before.paidBy, after.paidBy);
  add("note", before.note || "—", after.note || "—");
  return out;
}

// ---- Reading ----

export type HistoryFilter = { section?: string; person?: string; q?: string };

export type HistoryRow = {
  id: string;
  time: string;
  who: string;
  what: string;
  label: string;
  /** "סכום: ₪240 ← ₪204", one per changed field. */
  changes: string[];
  source: string;
  section: string;
};

export type HistoryDay = { key: string; label: string; rows: HistoryRow[] };

export type HistoryView = {
  days: HistoryDay[];
  /** Pass back as `cursor` for the next page; "" when this is the last one. */
  next: string;
  /** Person chips: the users and the systems that wrote events. */
  people: string[];
  filter: { section: Section | ""; person: string; q: string };
};

/** The empty-log text: "nothing found" when a filter is on, else "nothing logged yet". */
export function emptyHistory(filter: HistoryView["filter"]): { title: string; hint: string; filtered: boolean } {
  const q = filter.q.trim();
  if (q || filter.section || filter.person) {
    return { title: q ? `לא נמצאו פעולות ל״${q}״` : "לא נמצאו פעולות", hint: "אין פעולות שמתאימות לסינון.", filtered: true };
  }
  return { title: "אין פעולות", hint: "כל הוספה, שינוי ומחיקה יירשמו כאן.", filtered: false };
}

export function parseSection(raw: string | undefined): Section | "" {
  return SECTIONS.find((s) => s === raw) ?? "";
}

/** "סכום: ₪240 ← ₪204" (before first; the arrow points at the new value). */
export function changeText(c: Change, name: (actor: string) => string = (a) => a): string {
  const show = (v: string) => (c.field === "payer" ? name(v) : v);
  return `${FIELD_NAMES[c.field] ?? c.field}: ${show(c.from)} ← ${show(c.to)}`;
}

const isEmail = (actor: string) => actor.includes("@");

/** Old events were written "RiseUp". Show the Hebrew spelling. */
const spell = (s: string) => (s === "RiseUp" ? "רייזאפ" : s);

/** One page of events (50), newest first, filtered, grouped by day. `cursor` is the `at` of the last event shown. */
export async function loadHistory(
  db: Db,
  filter: HistoryFilter = {},
  cursor = "",
  now: Date = new Date(),
): Promise<HistoryView> {
  const section = parseSection(filter.section);
  const q = (filter.q ?? "").trim().toLowerCase();

  const users = await db.repo<User>("users").list();
  const names = new Map(users.map((u) => [u.id, userName(u)]));
  const who = (actor: string) => (isEmail(actor) ? (names.get(actor) ?? firstName("", actor)) : spell(actor));
  const people = new Set(names.values());
  const person = filter.person ?? "";

  const matches = (e: AuditEvent) =>
    (!section || e.section === section) &&
    (!person || who(e.actor) === person) &&
    (!q || `${e.label} ${who(e.actor)} ${spell(e.source)} ${e.changes.map((c) => changeText(c, who)).join(" ")}`.toLowerCase().includes(q));

  // Read in batches until the page is full (plus one, to know if there is a next page) or the log ends.
  const picked: AuditEvent[] = [];
  let position = cursor;
  for (;;) {
    const batch = await db.repo<AuditEvent>(COLLECTION).list({
      ...(position ? { where: [{ field: "at", op: "<" as const, value: position }] } : {}),
      orderBy: { field: "at", direction: "desc" },
      limit: BATCH,
    });
    for (const e of batch) {
      if (!isEmail(e.actor)) people.add(spell(e.actor));
      if (picked.length <= PAGE_SIZE && matches(e)) picked.push(e);
    }
    if (batch.length < BATCH || picked.length > PAGE_SIZE) break;
    position = batch[batch.length - 1].at;
  }
  const hasMore = picked.length > PAGE_SIZE;
  const page = picked.slice(0, PAGE_SIZE);

  const today = todayIso(now);
  const days = new Map<string, HistoryDay>();
  for (const e of page) {
    const date = todayIso(new Date(e.at));
    let day = days.get(date);
    if (!day) {
      day = { key: date, label: dayHeading(date, today), rows: [] };
      days.set(date, day);
    }
    day.rows.push({
      id: e.id,
      time: clockText(e.at),
      who: who(e.actor),
      what: ACTION_TEXT[e.action],
      label: e.label,
      changes: e.changes.map((c) => changeText(c, who)),
      source: spell(e.source),
      section: SECTION_NAMES[e.section],
    });
  }
  return {
    days: [...days.values()],
    next: hasMore ? page[page.length - 1].at : "",
    people: [...people].sort((a, b) => a.localeCompare(b, "he")),
    filter: { section, person, q: filter.q ?? "" },
  };
}
