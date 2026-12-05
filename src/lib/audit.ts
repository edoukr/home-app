import type { Db } from "@/lib/db";
import { formatDate } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { todayIso, type Expense, type ExpenseSource } from "@/lib/expenses";
import { dayHeading } from "@/lib/sync-history";
import { clockText } from "@/lib/sync-log";
import { firstName, type User } from "@/lib/users";

export const COLLECTION = "audit";
export const PAGE_SIZE = 50;
/** How many events are read from the database in one go while filtering. */
export const BATCH = 200;

export const SECTIONS = ["expenses"] as const;
export type Section = (typeof SECTIONS)[number];
export const SECTION_NAMES: Record<Section, string> = { expenses: "הוצאות" };

export type Action = "add" | "edit" | "delete";
export const ACTION_TEXT: Record<Action, string> = { add: "הוסיף", edit: "שינה", delete: "מחק" };

/** Where a change came from. */
export type Source = "ידני" | "RiseUp" | "Gmail";

export type Change = { field: string; from: string; to: string };

export type AuditEvent = {
  id: string;
  section: Section;
  action: Action;
  entityId: string;
  /** The item, in words ("חלב · ₪45.90"). */
  label: string;
  changes: Change[];
  /** The signed-in user's email, or the system source ("RiseUp"). */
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

// ---- Expenses ----

/** The source label of an expense. Old ones have no source and count as manual. */
export function sourceName(source: ExpenseSource | undefined): Source {
  if (source === "riseup") return "RiseUp";
  if (source === "gmail") return "Gmail";
  return "ידני";
}

export const FIELD_NAMES: Record<string, string> = {
  amount: "סכום",
  category: "קטגוריה",
  date: "תאריך",
  payer: "משלם",
  note: "הערה",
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

export function parseSection(raw: string | undefined): Section | "" {
  return SECTIONS.find((s) => s === raw) ?? "";
}

/** "סכום: ₪240 ← ₪204" (before first; the arrow points at the new value). */
export function changeText(c: Change, name: (actor: string) => string = (a) => a): string {
  const show = (v: string) => (c.field === "payer" ? name(v) : v);
  return `${FIELD_NAMES[c.field] ?? c.field}: ${show(c.from)} ← ${show(c.to)}`;
}

const isEmail = (actor: string) => actor.includes("@");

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
  const names = new Map(users.map((u) => [u.id, firstName(u.name, u.id)]));
  const who = (actor: string) => (isEmail(actor) ? (names.get(actor) ?? firstName("", actor)) : actor);
  const people = new Set(names.values());
  const person = filter.person ?? "";

  const matches = (e: AuditEvent) =>
    (!section || e.section === section) &&
    (!person || who(e.actor) === person) &&
    (!q || `${e.label} ${who(e.actor)} ${e.source} ${e.changes.map((c) => changeText(c, who)).join(" ")}`.toLowerCase().includes(q));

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
      if (!isEmail(e.actor)) people.add(e.actor);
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
      source: e.source,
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
