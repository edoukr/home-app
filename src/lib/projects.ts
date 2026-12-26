import type { Change } from "@/lib/audit";
import { buyLabel, costLabel, logProject, logProjectSave, projectSnapshot, taskLabel } from "@/lib/audit-projects";
import type { Db } from "@/lib/db";
import { formatShekel } from "@/lib/expense-month";
import { dateText, formatDate } from "@/lib/dates";
import {
  addExpense,
  deleteExpense,
  type Expense,
  getExpense,
  MAX_NOTE_LENGTH as MAX_EXPENSE_NOTE,
  isTooBigAmount,
  isValidDate,
  parseAmountToAgorot,
  parseExpense,
  restoreExpense,
  todayIso,
  updateExpense,
} from "@/lib/expenses";

/** In display order: idea, then in progress, then done. */
export const STATUSES = ["רעיון", "בעבודה", "הושלם"] as const;
export type Status = (typeof STATUSES)[number];
export const DEFAULT_STATUS: Status = "בעבודה";
/** A new project starts as an idea or in progress. "הושלם" is set later, from the project page. */
export const CREATE_STATUSES: readonly Status[] = ["רעיון", "בעבודה"];
export const DONE_STATUS: Status = "הושלם";
export const ACTIVE_STATUS: Status = "בעבודה";

export const MAX_NAME_LENGTH = 80;
export const MAX_NOTE_LENGTH = 500;
export const MAX_ITEM_LENGTH = 200;

export const KINDS = ["task", "buy"] as const;
export type Kind = (typeof KINDS)[number];

const PROJECTS = "projects";
export const ITEMS = "project-items";
export const COSTS = "project-costs";

export type Project = {
  id: string;
  name: string;
  status: Status;
  /** "" when not set. */
  note: string;
  /** Date (YYYY-MM-DD) each stage started. A stage is missing when no date is known. */
  stageDates: Partial<Record<Status, string>>;
  /** Integer agorot, or null when no budget was set. */
  budget: number | null;
  createdAt: string;
  /** Set on every edit. With createdAt it is the version an edit form was loaded with. */
  updatedAt?: string;
  /** Last time something on the project changed (task, purchase, cost, photo). Not a form version. Missing for old projects. */
  activityAt?: string;
  /** Set when the project was deleted: hidden everywhere, can be restored, purged after a week. "" or missing when live. */
  deletedAt?: string;
};

/** A cost entered on the project. */
export type ProjectCost = {
  id: string;
  projectId: string;
  text: string;
  /** Integer agorot. */
  amount: number;
  createdAt: string;
};

export type ProjectItem = {
  id: string;
  projectId: string;
  kind: Kind;
  text: string;
  /** Integer agorot. Only "buy" items have one; null when not set. */
  price: number | null;
  /** Store id for a "buy" item, "" for the project-default store. */
  storeId: string;
  /** Bought. */
  done: boolean;
  /** Ticked in the cart on the shopping list, not bought yet. */
  checked: boolean;
  /** The office expense logged when this item was ticked with "כמה שילמנו?" (#912). "" for none. */
  expenseId?: string;
  createdAt: string;
};

export type ProjectInput = {
  name?: string;
  status?: string;
  note?: string;
  /** Shekels as typed; "" for none. */
  budget?: string;
  /** Per stage, DD/MM/YYYY as typed; "" or missing for none. */
  dates?: Partial<Record<Status, string>>;
  /** Version the edit form was loaded with (see `projectVersion`). Missing: no stale check. */
  version?: string;
};
export type ProjectField = keyof ProjectInput;
/** The date field of a stage in the edit form: `date0`, `date1`, `date2`. */
export type DateField = `date${number}`;
/** `dates` is the first date problem; `date0`.. say which field it is under. */
export type ProjectErrors = Partial<Record<ProjectField | DateField, string>>;
export type ValidProject = Omit<Project, "id" | "createdAt">;
export type ProjectValidation = { ok: true; value: ValidProject } | { ok: false; errors: ProjectErrors };

export type ItemInput = { text?: string; price?: string; storeId?: string };
export type ItemField = keyof ItemInput;
export type ItemErrors = Partial<Record<ItemField, string>>;
export type ValidItem = { text: string; price: number | null; storeId: string };
export type ItemValidation = { ok: true; value: ValidItem } | { ok: false; errors: ItemErrors };

export const ERRORS = {
  name: `צריך שם (עד ${MAX_NAME_LENGTH} תווים)`,
  status: "צריך לבחור סטטוס",
  note: `ההערה ארוכה מדי (עד ${MAX_NOTE_LENGTH} תווים)`,
  budget: "התקציב צריך להיות גדול מאפס, עד שתי ספרות אחרי הנקודה",
  budgetTooBig: "הסכום גדול מדי, המקסימום הוא ₪1,000,000",
  dates: "התאריך צריך להיות בצורה יום/חודש/שנה, למשל 03/12/2026",
  datesOrder: "תאריך של שלב לא יכול להיות לפני התאריך של השלב הקודם",
  stale: "מישהו שמר לפניכם. בדקו ולחצו שמירה",
  staleHead: "מישהו שמר לפניכם",
  /** No digits: an example date reads like a date that was saved. */
  datePlaceholder: "יום/חודש/שנה",
  costText: `צריך תיאור (עד ${MAX_ITEM_LENGTH} תווים)`,
  costAmount: "הסכום צריך להיות גדול מאפס, עד שתי ספרות אחרי הנקודה",
  costTooBig: "הסכום גדול מדי, המקסימום הוא ₪1,000,000",
  text: `צריך טקסט (עד ${MAX_ITEM_LENGTH} תווים)`,
  price: "המחיר צריך להיות גדול מאפס, עד שתי ספרות אחרי הנקודה",
  priceTooBig: "המחיר גדול מדי, המקסימום הוא ₪1,000,000",
} as const;

export function isStatus(value: string): value is Status {
  return (STATUSES as readonly string[]).includes(value);
}

export function isKind(value: string): value is Kind {
  return (KINDS as readonly string[]).includes(value);
}

export function validateProject(input: ProjectInput): ProjectValidation {
  const errors: ProjectErrors = {};

  const name = (input.name ?? "").trim();
  if (!name || name.length > MAX_NAME_LENGTH) errors.name = ERRORS.name;

  const status = (input.status ?? "").trim();
  if (!isStatus(status)) errors.status = ERRORS.status;

  // Browsers send a line break as CRLF; count it as one character, like the textarea does.
  const note = (input.note ?? "").replace(/\r\n?/g, "\n").trim();
  if (note.length > MAX_NOTE_LENGTH) errors.note = ERRORS.note;

  let budget: number | null = null;
  const budgetRaw = (input.budget ?? "").trim();
  if (budgetRaw !== "") {
    const parsed = parseAmountToAgorot(budgetRaw);
    if (parsed === undefined) errors.budget = isTooBigAmount(budgetRaw) ? ERRORS.budgetTooBig : ERRORS.budget;
    else budget = parsed;
  }

  // Dates of stages after the current one are dropped: moving back clears the later stages.
  const stageDates: Partial<Record<Status, string>> = {};
  let before = "";
  const last = isStatus(status) ? STATUSES.indexOf(status) : STATUSES.length - 1;
  for (const [i, stage] of STATUSES.entries()) {
    const raw = (input.dates?.[stage] ?? "").trim();
    if (raw === "") continue;
    const iso = parseDisplayDate(raw);
    if (iso === undefined) {
      errors.dates = ERRORS.dates;
      errors[`date${i}`] = ERRORS.dates;
    } else if (i <= last) {
      if (iso < before) {
        errors.dates ??= ERRORS.datesOrder;
        errors[`date${i}`] = ERRORS.datesOrder;
      }
      before = iso;
      stageDates[stage] = iso;
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  return { ok: true, value: { name, status: status as Status, note, budget, stageDates } };
}

/** "03/12/2026" (or "3.12.2026", "3-12-2026") to "2026-12-03". undefined when not a real date. */
export function parseDisplayDate(raw: string): string | undefined {
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(raw.trim());
  if (!m) return undefined;
  const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return isValidDate(iso) ? iso : undefined;
}

export type CostInput = { text?: string; amount?: string };
export type CostField = "text" | "amount";
export type CostErrors = Partial<Record<CostField, string>>;
export type CostValidation =
  | { ok: true; value: { text: string; amount: number } }
  | { ok: false; errors: CostErrors };

export function validateCost(input: CostInput): CostValidation {
  const errors: CostErrors = {};
  const text = (input.text ?? "").trim();
  if (!text || text.length > MAX_ITEM_LENGTH) errors.text = ERRORS.costText;
  const amountRaw = (input.amount ?? "").trim();
  const amount = parseAmountToAgorot(amountRaw);
  if (amount === undefined) errors.amount = isTooBigAmount(amountRaw) ? ERRORS.costTooBig : ERRORS.costAmount;
  if (errors.text || amount === undefined) return { ok: false, errors };
  return { ok: true, value: { text, amount } };
}

export type StageRow = { stage: Status; date: string | undefined };
export type Timeline = { past: StageRow[]; current: StageRow; future: StageRow[] };

/** Splits the stages around the current one. Dates are YYYY-MM-DD or undefined. */
export function buildTimeline(project: Pick<Project, "status" | "stageDates">): Timeline {
  const at = STATUSES.indexOf(project.status);
  const row = (stage: Status): StageRow => ({ stage, date: project.stageDates[stage] });
  return {
    // A past stage with no date was never visited: leave it out.
    past: STATUSES.slice(0, at).map(row).filter((r) => r.date),
    current: row(project.status),
    future: STATUSES.slice(at + 1).map(row),
  };
}

/** "רעיון 01/12/2026 · בעבודה 03/12/2026"; a stage with no date shows just its name. */
export function pastText(past: readonly StageRow[]): string {
  return past.map((r) => (r.date ? `${r.stage} ${formatDate(r.date)}` : r.stage)).join(" · ");
}

/** Dates after a save: typed dates win; a stage newly entered gets today; others stay. */
export function mergeStageDates(
  previous: Pick<Project, "status" | "stageDates"> | undefined,
  next: Pick<ValidProject, "status" | "stageDates">,
  today: string,
): Partial<Record<Status, string>> {
  const dates = { ...next.stageDates };
  if (!dates[next.status]) {
    dates[next.status] = (previous?.status === next.status ? previous.stageDates[next.status] : undefined) ?? today;
  }
  return dates;
}

/** What an edit form was loaded with, to notice that someone else saved in between. */
export function projectVersion(project: Pick<Project, "createdAt" | "updatedAt">): string {
  return project.updatedAt ?? project.createdAt;
}

/** Edit form values (text as shown to the user) for a project. */
export function projectFormValues(project: Project): Record<string, string> {
  return {
    name: project.name,
    status: project.status,
    note: project.note,
    budget: project.budget === null ? "" : String(project.budget / 100),
    version: projectVersion(project),
    ...Object.fromEntries(STATUSES.map((s, i) => [`date${i}`, project.stageDates[s] ? formatDate(project.stageDates[s]) : ""])),
  };
}

const FORM_LABELS: Record<string, string> = { name: "שם", status: "סטטוס", budget: "תקציב", note: "הערה" };

const same = (a: string | undefined, b: string | undefined) => (a ?? "").trim() === (b ?? "").trim();

/**
 * Three-way merge after "someone saved first". `base` is what the form was loaded with, `mine` what was typed,
 * `theirs` what is saved now. A field only I changed keeps mine, a field only they changed takes theirs, and a
 * field both changed (differently) keeps mine and is listed in `conflicts`. `theirChanges` is base vs theirs.
 */
export function mergeStale(
  base: Record<string, string>,
  mine: Record<string, string>,
  theirs: Record<string, string>,
): { values: Record<string, string>; theirChanges: string[]; conflicts: string[] } {
  const label = (key: string) => FORM_LABELS[key] ?? `תאריך: ${STATUSES[Number(key.slice(4))]}`;
  const keys = ["name", "status", "budget", ...STATUSES.map((_, i) => `date${i}`), "note"];
  const values = { ...mine };
  const theirChanges: string[] = [];
  const conflicts: string[] = [];
  for (const k of keys) {
    if (same(base[k], theirs[k])) continue;
    theirChanges.push(label(k));
    if (same(base[k], mine[k])) values[k] = theirs[k] ?? "";
    else if (!same(mine[k], theirs[k])) conflicts.push(label(k));
  }
  return { values, theirChanges, conflicts };
}

/** The "someone saved first" message with the names of the fields they changed, and the ones we both changed. */
export function staleMessage(changed: readonly string[], conflicts: readonly string[] = []): string {
  if (changed.length === 0) return ERRORS.stale;
  const kept = conflicts.length === 0 ? "" : ` השארנו את מה שכתבתם: ${conflicts.join(", ")}.`;
  return `${ERRORS.staleHead}: ${changed.join(", ")}.${kept} בדקו ולחצו שמירה`;
}

/** Stages after `status` that have a date: the dates a move back to `status` drops. */
export function droppedStages(previous: Pick<Project, "stageDates">, status: Status): Status[] {
  return STATUSES.slice(STATUSES.indexOf(status) + 1).filter((s) => !!previous.stageDates[s]);
}

/** Status and dates in one URL-safe text: "בעבודה|2026-12-01|2026-12-03|". For the undo after a move back. */
export function encodeStageState(project: Pick<Project, "status" | "stageDates">): string {
  return [project.status, ...STATUSES.map((s) => project.stageDates[s] ?? "")].join("|");
}

/** Reverse of `encodeStageState`; undefined when the text is not one. */
export function decodeStageState(text: string): Pick<Project, "status" | "stageDates"> | undefined {
  const [status, ...dates] = text.split("|");
  if (!isStatus(status) || dates.length !== STATUSES.length) return undefined;
  const stageDates: Partial<Record<Status, string>> = {};
  for (const [i, date] of dates.entries()) {
    if (date === "") continue;
    if (!isValidDate(date)) return undefined;
    stageDates[STATUSES[i]] = date;
  }
  return { status, stageDates };
}

export function costTotal(list: readonly Pick<ProjectCost, "amount">[]): number {
  return list.reduce((sum, c) => sum + c.amount, 0);
}

/** A to-buy item that was bought (ticked) and has a price counts as spent on the project, without typing it again. */
export type BoughtCost = { id: string; text: string; amount: number };

export function boughtCosts(list: readonly ProjectItem[]): BoughtCost[] {
  return list.flatMap((i) => (i.kind === "buy" && i.done && i.price !== null ? [{ id: i.id, text: i.text, amount: i.price }] : []));
}

/** Typed costs plus bought to-buy items with a price. */
export function spentTotal(typed: readonly Pick<ProjectCost, "amount">[], list: readonly ProjectItem[]): number {
  return costTotal(typed) + costTotal(boughtCosts(list));
}

/**
 * The one money line of a project (Edo, 2026-12-17, #704). Page: "שולם ₪300 מתוך ₪1,000 · עוד ₪120 לקנות".
 * Card (short): "₪300 / ₪1,000 · עוד ₪120". `toBuy` is the priced open to-buy total, null when none.
 * "" when there is nothing to show.
 */
export function moneyLine(budget: number | null, spent: number, toBuy: number | null, short = false): string {
  return moneyParts(budget, spent, toBuy, short).join(LINE_SEPARATOR);
}

/** Separator between the parts of a project line. */
export const LINE_SEPARATOR = " · ";

/** The parts of `moneyLine`. Each part is shown whole (never broken across lines). */
export function moneyParts(budget: number | null, spent: number, toBuy: number | null, short = false): string[] {
  const parts: string[] = [];
  if (budget !== null) {
    parts.push(short ? `${formatShekel(spent)} / ${formatShekel(budget)}` : `שולם ${formatShekel(spent)} מתוך ${formatShekel(budget)}`);
  } else if (spent > 0) {
    parts.push(short ? formatShekel(spent) : `שולם ${formatShekel(spent)}`);
  }
  if (toBuy !== null) parts.push(short ? `עוד ${formatShekel(toBuy)}` : `עוד ${formatShekel(toBuy)} לקנות`);
  return parts;
}

/** True when costs pass the budget. */
export function overBudget(budget: number | null, spent: number): boolean {
  return budget !== null && spent > budget;
}

/** Share of the budget spent, 0 to 100, for the bar. */
export function budgetPercent(budget: number | null, spent: number): number {
  if (budget === null) return 0;
  return Math.min(100, Math.round((spent / budget) * 100));
}

/** A task has no price. A to-buy item may have one. */
export function validateItem(kind: Kind, input: ItemInput): ItemValidation {
  const errors: ItemErrors = {};

  const text = (input.text ?? "").trim();
  if (!text || text.length > MAX_ITEM_LENGTH) errors.text = ERRORS.text;

  let price: number | null = null;
  const priceRaw = (input.price ?? "").trim();
  if (kind === "buy" && priceRaw !== "") {
    const parsed = parseAmountToAgorot(priceRaw);
    if (parsed === undefined) errors.price = isTooBigAmount(priceRaw) ? ERRORS.priceTooBig : ERRORS.price;
    else price = parsed;
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };
  // Only to-buy items have a store.
  const storeId = kind === "buy" ? (input.storeId ?? "").trim() : "";
  return { ok: true, value: { text, price, storeId } };
}

/** List order: in progress first, then ideas, then done. */
export const LIST_ORDER: readonly Status[] = ["בעבודה", "רעיון", "הושלם"];
const statusOrder = (s: Status) => LIST_ORDER.indexOf(s);

/** "בעבודה", then "רעיון", then "הושלם"; by name inside a status. */
export function sortProjects(projects: readonly Project[]): Project[] {
  return [...projects].sort(
    (a, b) =>
      statusOrder(a.status) - statusOrder(b.status) ||
      a.name.localeCompare(b.name, "he") ||
      a.id.localeCompare(b.id),
  );
}

/** The newest time the project was touched: its own edit, or its newest item, cost or photo. */
export function lastActivity(
  project: Pick<Project, "createdAt" | "updatedAt" | "activityAt">,
  own: readonly Pick<ProjectItem, "createdAt">[] = [],
  ownCosts: readonly Pick<ProjectCost, "createdAt">[] = [],
): string {
  return [project.createdAt, project.updatedAt, project.activityAt, ...own.map((i) => i.createdAt), ...ownCosts.map((c) => c.createdAt)]
    .filter((t): t is string => !!t)
    .reduce((a, b) => (b > a ? b : a), "");
}

/** Projects "בעבודה" by last activity, newest first. Everything else keeps `sortProjects` order (also breaks a tie). */
export function sortByActivity<T extends { project: Project; activity: string }>(entries: readonly T[]): T[] {
  const idx = new Map(sortProjects(entries.map((e) => e.project)).map((p, i) => [p.id, i]));
  const rank = (e: T) => idx.get(e.project.id) as number;
  return [...entries].sort((a, b) => {
    if (a.project.status === ACTIVE_STATUS && b.project.status === ACTIVE_STATUS && a.activity !== b.activity) {
      return a.activity < b.activity ? 1 : -1;
    }
    return rank(a) - rank(b);
  });
}

/** Active projects (sorted) and done projects (sorted, shown folded at the bottom). */
export function splitProjects(projects: readonly Project[]): { active: Project[]; done: Project[] } {
  const sorted = sortProjects(projects);
  return {
    active: sorted.filter((p) => p.status !== DONE_STATUS),
    done: sorted.filter((p) => p.status === DONE_STATUS),
  };
}

/** Open items first, ticked at the bottom; oldest first inside each. */
export function sortItems(items: readonly ProjectItem[]): ProjectItem[] {
  return [...items].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * Like `sortItems`, but a row stays where it was when its `done` flag changes: it sorts by the
 * flag it had when first seen (`seen`; new ids use their current flag). Fast taps never move the next row.
 */
export function sortItemsStable<T extends Pick<ProjectItem, "id" | "done" | "createdAt">>(
  items: readonly T[],
  seen: ReadonlyMap<string, boolean>,
): T[] {
  const flag = (i: T) => seen.get(i.id) ?? i.done;
  return [...items].sort(
    (a, b) => Number(flag(a)) - Number(flag(b)) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
}

export type Counts = { openTasks: number; toBuy: number };

export function countItems(items: readonly ProjectItem[]): Counts {
  return {
    openTasks: items.filter((i) => i.kind === "task" && !i.done).length,
    toBuy: items.filter((i) => i.kind === "buy" && !i.done).length,
  };
}

/** Agorot of the open to-buy items that have a price. */
export function buyTotal(items: readonly ProjectItem[]): number {
  return items.filter((i) => i.kind === "buy" && !i.done).reduce((sum, i) => sum + (i.price ?? 0), 0);
}

/** Planned spend: open to-buy prices, or null when none has a price (a 0 would read as a fact). */
export function plannedTotal(items: readonly ProjectItem[]): number | null {
  return hasBuyPrice(items) ? buyTotal(items) : null;
}

/** True when at least one open to-buy item has a price. Without one the total would read as a fact. */
export function hasBuyPrice(items: readonly ProjectItem[]): boolean {
  return items.some((i) => i.kind === "buy" && !i.done && i.price !== null);
}

export type Progress = { done: number; total: number };

/** Tasks only (to-buy items are not progress). */
export function taskProgress(items: readonly ProjectItem[]): Progress {
  const tasks = items.filter((i) => i.kind === "task");
  return { done: tasks.filter((i) => i.done).length, total: tasks.length };
}

/** Oldest open task text, or undefined. */
export function nextTask(items: readonly ProjectItem[]): string | undefined {
  return sortItems(items.filter((i) => i.kind === "task" && !i.done))[0]?.text;
}

/** "3 משימות פתוחות · 2 לקנות", "משימה אחת פתוחה · פריט אחד לקנות". */
export function countsText(counts: Counts): string {
  const { openTasks: t, toBuy: b } = counts;
  const tasks = t === 0 ? "אין משימות פתוחות" : t === 1 ? "משימה אחת פתוחה" : `${t} משימות פתוחות`;
  const buy = b === 0 ? "אין מה לקנות" : b === 1 ? "פריט אחד לקנות" : `${b} לקנות`;
  return `${tasks} · ${buy}`;
}

/** One list line: "צבע לבן · ₪120". */
export function itemLine(item: Pick<ProjectItem, "text" | "price">): string {
  return item.price === null ? item.text : `${item.text} · ${formatShekel(item.price)}`;
}

/** The price part of a line ("₪120.50"), "" when there is none. */
export function priceLabel(price: number | null): string {
  return price === null ? "" : formatShekel(price);
}

/** The price label of a price as typed, "" when it is empty or not a number. */
export function typedPriceLabel(priceRaw: string): string {
  const parsed = priceRaw.trim() === "" ? undefined : parseAmountToAgorot(priceRaw.trim());
  return priceLabel(parsed ?? null);
}

/** The line of a to-buy item as typed, before the server has it: the price is parsed and formatted like a saved one. */
export function typedItemLine(text: string, priceRaw: string): string {
  const parsed = priceRaw.trim() === "" ? undefined : parseAmountToAgorot(priceRaw.trim());
  return itemLine({ text: text.trim(), price: parsed ?? null });
}

/** "3 פרויקטים בעבודה", "פרויקט אחד בעבודה", "אין פרויקט פעיל". */
export function activeProjectsText(count: number): string {
  if (count === 0) return "אין פרויקט פעיל";
  if (count === 1) return "פרויקט אחד בעבודה";
  return `${count} פרויקטים בעבודה`;
}

/** "3 רעיונות", "רעיון אחד". */
export function ideasText(count: number): string {
  return count === 1 ? "רעיון אחד" : `${count} רעיונות`;
}

/** "הבא: לצבוע את הקיר · מדף": the oldest open task of the first project that has one. */
export function nextTaskText(projects: readonly Project[], tasks: readonly ProjectItem[]): string | undefined {
  for (const project of sortProjects(projects)) {
    const task = sortItems(tasks.filter((t) => t.projectId === project.id && !t.done))[0];
    if (task) return `הבא: ${task.text} · ${project.name}`;
  }
  return undefined;
}

/**
 * Home tile line. Next task of an active project; when none is active, of the newest
 * unfinished project that has an open task; else the active count.
 */
export function homeProjectsText(projects: readonly Project[], tasks: readonly ProjectItem[]): string {
  const active = projects.filter((p) => p.status === ACTIVE_STATUS);
  const next = nextTaskText(active, tasks);
  if (next) return next;
  if (active.length > 0) return activeProjectsText(active.length);
  const recent = projects
    .filter((p) => p.status !== DONE_STATUS)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  for (const p of recent) {
    const text = nextTaskText([p], tasks);
    if (text) return text;
  }
  const ideas = projects.filter((p) => p.status === "רעיון").length;
  return ideas > 0 ? ideasText(ideas) : activeProjectsText(0);
}

/** The stage a one-tap button moves to, and its label. Done has no next stage. */
export function nextStage(status: Status): { stage: Status; label: string } | undefined {
  if (status === "רעיון") return { stage: "בעבודה", label: "התחלנו" };
  if (status === "בעבודה") return { stage: DONE_STATUS, label: "סיימנו" };
  return undefined;
}

/** "בעבודה מאז 05/12": the status line under the title. Money has its own line (moneyLine). */
export function statusLine(project: Pick<Project, "status" | "stageDates">, today = ""): string {
  const date = project.stageDates[project.status];
  if (project.status === DONE_STATUS && date) {
    // A finished thing has a date it ended, not a "since". Today and yesterday read as words.
    const when = today ? dateText(date, today) : formatDate(date);
    return when === "היום" || when === "אתמול" ? `${project.status} ${when}` : `${project.status} ב־${when}`;
  }
  return date ? `${project.status} מאז ${formatDate(date).slice(0, 5)}` : project.status;
}

/** "נשארו 3 משימות ו-10 דברים לקנות" for the sheet before finishing; "" when nothing is open. */
export function openItemsText(counts: Counts): string {
  const parts = [];
  if (counts.openTasks > 0) parts.push(counts.openTasks === 1 ? "משימה אחת" : `${counts.openTasks} משימות`);
  if (counts.toBuy > 0) parts.push(counts.toBuy === 1 ? "פריט אחד לקנות" : `${counts.toBuy} דברים לקנות`);
  if (parts.length === 0) return "";
  // "ו-" only before a digit; before a word the vav is attached.
  const [first, ...rest] = parts;
  return `נשארו ${[first, ...rest.map((r) => (/^\d/.test(r) ? `ו-${r}` : `ו${r}`))].join(" ")}`;
}

/** Toast after a stage move: "הפרויקט הושלם". */
export function stageMovedText(status: Status): string {
  if (status === DONE_STATUS) return "הפרויקט הושלם";
  if (status === "בעבודה") return "התחלנו לעבוד על הפרויקט";
  return "הפרויקט חזר לרעיון";
}

/** Toast after a move back: "נשמר. התאריך של שלב ״בעבודה״ נמחק". */
export function droppedDatesText(dropped: readonly string[]): string {
  const names = dropped.map((d) => `״${d}״`).join(", ");
  return dropped.length === 1
    ? `נשמר. התאריך של שלב ${names} נמחק`
    : `נשמר. התאריכים של השלבים ${names} נמחקו`;
}

/** Card line: "הבא: X · 3 לקנות · ₪2,250 מתוך ₪2,500". Ideas: just the first task. Done: no "הבא". */
export function cardLine(s: Pick<ProjectSummary, "project" | "counts" | "next" | "spent" | "planned">): string {
  return cardParts(s).join(LINE_SEPARATOR);
}

/** The parts of `cardLine`. "הבא: ..." may wrap; every other part is short and stays whole. */
export function cardParts(s: Pick<ProjectSummary, "project" | "counts" | "next" | "spent" | "planned">): string[] {
  const { project, counts, next, spent, planned } = s;
  if (project.status === DONE_STATUS) return moneyParts(project.budget, spent, null, true);
  const parts: string[] = [];
  if (next) parts.push(`הבא: ${next}`);
  if (project.status !== "רעיון") {
    if (counts.toBuy > 0) parts.push(`${counts.toBuy} לקנות`);
    parts.push(...moneyParts(project.budget, spent, planned, true));
  }
  return parts;
}

/** Projects saved before the timeline and budget have no `stageDates` or `budget`. */
type StoredProject = Omit<Project, "stageDates" | "budget"> & {
  stageDates?: Project["stageDates"];
  budget?: number | null;
};

const withDefaults = (p: StoredProject): Project => ({ ...p, stageDates: p.stageDates ?? {}, budget: p.budget ?? null });

function costs(db: Db) {
  return db.repo<ProjectCost>(COSTS);
}

/** Repo view that fills the new fields on read. */
function projects(db: Db) {
  const repo = db.repo<StoredProject>(PROJECTS);
  return {
    list: async (options?: Parameters<typeof repo.list>[0]) => (await repo.list(options)).filter((p) => !p.deletedAt).map(withDefaults),
    get: async (id: string) => {
      const p = await repo.get(id);
      return p && !p.deletedAt ? withDefaults(p) : undefined;
    },
    create: async (data: Omit<Project, "id">) => withDefaults(await repo.create(data)),
    mutate: async (id: string, change: Parameters<typeof repo.mutate>[1]) => {
      const p = await repo.mutate(id, change);
      return p && withDefaults(p);
    },
  };
}

/** Items saved before stores or the shopping list existed have no `storeId` or `checked`. */
type StoredProjectItem = Omit<ProjectItem, "storeId" | "checked"> & { storeId?: string; checked?: boolean };

function items(db: Db) {
  return db.repo<StoredProjectItem>(ITEMS);
}

const withStore = (i: StoredProjectItem): ProjectItem => ({ ...i, storeId: i.storeId ?? "", checked: i.checked ?? false });

export async function listProjects(db: Db): Promise<Project[]> {
  return projects(db).list();
}

export async function getProject(db: Db, id: string): Promise<Project | undefined> {
  return projects(db).get(id);
}

export async function listProjectItems(db: Db, projectId: string): Promise<ProjectItem[]> {
  // Filter only: sorting in memory avoids a composite Firestore index.
  return sortItems((await items(db).list({ where: [{ field: "projectId", op: "==", value: projectId }] })).map(withStore));
}

/** Open to-buy items of every project. */
export async function listOpenBuyItems(db: Db): Promise<ProjectItem[]> {
  const all = await items(db).list({ where: [{ field: "kind", op: "==", value: "buy" }] });
  return all.map(withStore).filter((i) => !i.done);
}

/** Open tasks of every project. */
export async function listOpenTasks(db: Db): Promise<ProjectItem[]> {
  const all = await items(db).list({ where: [{ field: "kind", op: "==", value: "task" }] });
  return all.map(withStore).filter((i) => !i.done);
}

export type ProjectSummary = {
  project: Project;
  counts: Counts;
  progress: Progress;
  next: string | undefined;
  planned: number | null;
  spent: number;
};

/** All projects, split active/done, each with its open counts. */
export async function loadProjectSummaries(db: Db): Promise<{ active: ProjectSummary[]; done: ProjectSummary[] }> {
  const [all, allItems, allCosts] = await Promise.all([listProjects(db), items(db).list(), costs(db).list()]);
  const summary = (project: Project): ProjectSummary => {
    const own = allItems.map(withStore).filter((i) => i.projectId === project.id);
    const typed = allCosts.filter((c) => c.projectId === project.id);
    return {
      project,
      counts: countItems(own),
      progress: taskProgress(own),
      next: nextTask(own),
      planned: plannedTotal(own),
      spent: spentTotal(typed, own),
    };
  };
  const { active, done } = splitProjects(all);
  const withActivity = active.map((project) => ({
    project,
    activity: lastActivity(
      project,
      allItems.filter((i) => i.projectId === project.id),
      allCosts.filter((c) => c.projectId === project.id),
    ),
  }));
  return { active: sortByActivity(withActivity).map((e) => summary(e.project)), done: done.map(summary) };
}

/** Marks the project as touched now, so it rises in the list. Does not change the edit-form version. Skips a missing project. */
export async function touchProject(db: Db, id: string, now: Date = new Date()): Promise<void> {
  // mutate: a project that is gone is skipped, no error.
  await db.repo<StoredProject>(PROJECTS).mutate(id, () => ({ activityAt: now.toISOString() }));
}

/** How many projects are "בעבודה". */
export async function countActive(db: Db): Promise<number> {
  return (await projects(db).list({ where: [{ field: "status", op: "==", value: ACTIVE_STATUS }] })).length;
}

export type AddProjectResult = { ok: true; project: Project } | { ok: false; errors: ProjectErrors };

export async function addProject(db: Db, input: ProjectInput, now: Date = new Date(), actor = ""): Promise<AddProjectResult> {
  const result = validateProject(input);
  if (!result.ok) return result;
  if (!CREATE_STATUSES.includes(result.value.status)) return { ok: false, errors: { status: ERRORS.status } };
  const stageDates = mergeStageDates(undefined, result.value, todayIso(now));
  const project = await projects(db).create({ ...result.value, stageDates, createdAt: now.toISOString() });
  await logProject(db, actor, "add", project, project.name, [], now);
  return { ok: true, project };
}

export type SaveProjectResult =
  /** `dropped` and `undo` are set when moving back to an earlier stage dropped dates. */
  | { ok: true; dropped?: Status[]; undo?: string }
  | { ok: false; notFound: true }
  /** `stale` is set when someone saved after the form was loaded: the current project. */
  | { ok: false; errors: ProjectErrors; stale?: Project };

export async function updateProject(
  db: Db,
  id: string,
  input: ProjectInput,
  now: Date = new Date(),
  actor = "",
): Promise<SaveProjectResult> {
  const previous = await projects(db).get(id);
  if (!previous) return { ok: false, notFound: true };
  const result = validateProject(input);
  if (!result.ok) return result;
  const stageDates = mergeStageDates(previous, result.value, todayIso(now));
  let stale = false;
  const saved = await projects(db).mutate(id, (doc) => {
    stale = input.version !== undefined && input.version !== projectVersion(doc);
    return stale ? undefined : { ...result.value, stageDates, updatedAt: now.toISOString() };
  });
  if (!saved) return { ok: false, notFound: true };
  if (stale) return { ok: false, errors: { version: ERRORS.stale }, stale: saved };
  await logProjectSave(db, actor, previous, result.value, now);
  const dropped = droppedStages(previous, result.value.status);
  return dropped.length > 0 ? { ok: true, dropped, undo: encodeStageState(previous) } : { ok: true };
}

/** Puts a project back to a stage and its dates (the undo of a move back). false when it does not exist. */
export async function restoreStage(db: Db, id: string, state: Pick<Project, "status" | "stageDates">, now: Date = new Date(), actor = ""): Promise<boolean> {
  const previous = await projects(db).get(id);
  if (!previous) return false;
  const saved = await projects(db).mutate(id, () => ({ status: state.status, stageDates: state.stageDates, updatedAt: now.toISOString() }));
  if (!saved) return false;
  await logProjectSave(db, actor, previous, saved, now);
  return true;
}

export type AdvanceResult = { ok: true; undo: string; label: string } | { ok: false };

/**
 * One tap: moves the project to its next stage (today's date on it). With `markAll`, finishing also
 * ticks every open task. To-buy items not bought stay unticked: they leave the shopping list (the
 * project is done) but are never counted as spent. `undo` restores the stage.
 */
export async function advanceStage(db: Db, id: string, markAll = false, now: Date = new Date(), actor = ""): Promise<AdvanceResult> {
  const previous = await projects(db).get(id);
  const next = previous && nextStage(previous.status);
  if (!previous || !next) return { ok: false };
  const stageDates = mergeStageDates(previous, { status: next.stage, stageDates: previous.stageDates }, todayIso(now));
  await projects(db).mutate(id, () => ({ status: next.stage, stageDates, updatedAt: now.toISOString() }));
  await logProjectSave(db, actor, previous, { name: previous.name, status: next.stage }, now);
  if (markAll && next.stage === DONE_STATUS) {
    const open = (await items(db).list({ where: [{ field: "projectId", op: "==", value: id }] })).filter((i) => i.kind === "task" && !i.done);
    for (const i of open) await setItemDone(db, id, i.id, true, actor);
  }
  return { ok: true, undo: encodeStageState(previous), label: next.label };
}

/** A deleted project can be restored for this long, then it is purged. */
export const PURGE_DAYS = 7;

/**
 * Hides the project (soft delete) so the undo can bring it back with all its tasks, items, costs and photos.
 * Also purges projects deleted more than PURGE_DAYS ago; returns their ids so the caller can remove their photos.
 */
export async function deleteProject(db: Db, id: string, actor = "", now: Date = new Date()): Promise<string[]> {
  const project = await projects(db).get(id);
  if (project) {
    await db.repo<StoredProject>(PROJECTS).update(id, { deletedAt: now.toISOString() });
    await logProject(db, actor, "delete", project, project.name, [], now, projectSnapshot(project));
  }
  return purgeDeletedProjects(db, now);
}

/** Brings a deleted project back. False when it is not deleted (or never existed). */
export async function restoreProject(db: Db, id: string, actor = "", now: Date = new Date()): Promise<boolean> {
  const repo = db.repo<StoredProject>(PROJECTS);
  const stored = await repo.get(id);
  if (!stored?.deletedAt) return false;
  await repo.update(id, { deletedAt: "" });
  await logProject(db, actor, "add", stored, stored.name, [], now);
  return true;
}

/** Name of a project that is deleted (and can still be restored), for the undo message. */
export async function deletedProjectName(db: Db, id: string): Promise<string | undefined> {
  const stored = await db.repo<StoredProject>(PROJECTS).get(id);
  return stored?.deletedAt ? stored.name : undefined;
}

/** Removes projects deleted more than PURGE_DAYS ago, with their items and costs. Returns their ids. */
export async function purgeDeletedProjects(db: Db, now: Date = new Date()): Promise<string[]> {
  const repo = db.repo<StoredProject>(PROJECTS);
  const limit = new Date(now.getTime() - PURGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const old = (await repo.list()).filter((p) => p.deletedAt && p.deletedAt < limit);
  for (const p of old) {
    const own = await items(db).list({ where: [{ field: "projectId", op: "==", value: p.id }] });
    await Promise.all(own.map((i) => items(db).delete(i.id)));
    const ownCosts = await costs(db).list({ where: [{ field: "projectId", op: "==", value: p.id }] });
    await Promise.all(ownCosts.map((c) => costs(db).delete(c.id)));
    await repo.delete(p.id);
  }
  return old.map((p) => p.id);
}

export async function listProjectCosts(db: Db, projectId: string): Promise<ProjectCost[]> {
  const all = await costs(db).list({ where: [{ field: "projectId", op: "==", value: projectId }] });
  return all.sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
}

const itemLabel = (project: Pick<Project, "id" | "name">, kind: Kind, text: string) =>
  kind === "task" ? taskLabel(project, text) : buyLabel(project, text);

export type AddCostResult =
  | { ok: true; cost: ProjectCost }
  | { ok: false; notFound: true }
  | { ok: false; errors: CostErrors };

export async function addProjectCost(
  db: Db,
  projectId: string,
  input: CostInput,
  now: Date = new Date(),
  actor = "",
): Promise<AddCostResult> {
  const project = await projects(db).get(projectId);
  if (!project) return { ok: false, notFound: true };
  const result = validateCost(input);
  if (!result.ok) return result;
  const cost = await costs(db).create({ ...result.value, projectId, createdAt: now.toISOString() });
  await touchProject(db, projectId, now);
  await logProject(db, actor, "add", project, costLabel(project, cost.text, formatShekel(cost.amount)), [], now);
  return { ok: true, cost };
}

export type EditCostResult = { ok: true } | { ok: false; notFound: true } | { ok: false; errors: CostErrors };

/** Changes the text and amount of a typed cost. Only touches a cost that belongs to the given project. */
export async function updateProjectCost(
  db: Db,
  projectId: string,
  id: string,
  input: CostInput,
  actor = "",
  now: Date = new Date(),
): Promise<EditCostResult> {
  const cost = await costs(db).get(id);
  const project = await projects(db).get(projectId);
  if (!project || cost?.projectId !== projectId) return { ok: false, notFound: true };
  const result = validateCost(input);
  if (!result.ok) return result;
  await costs(db).update(id, result.value);
  await touchProject(db, projectId, now);
  const changes: Change[] = [];
  if (cost.text !== result.value.text) changes.push({ field: "text", from: cost.text, to: result.value.text });
  if (cost.amount !== result.value.amount) changes.push({ field: "amount", from: formatShekel(cost.amount), to: formatShekel(result.value.amount) });
  if (changes.length > 0) await logProject(db, actor, "edit", project, costLabel(project, result.value.text, formatShekel(result.value.amount)), changes, now);
  return { ok: true };
}

/** Only deletes a cost that belongs to the given project. */
export async function deleteProjectCost(db: Db, projectId: string, id: string, actor = ""): Promise<ProjectCost | undefined> {
  const cost = await costs(db).get(id);
  if (cost?.projectId !== projectId) return undefined;
  await costs(db).delete(id);
  await touchProject(db, projectId);
  const project = await projects(db).get(projectId);
  if (project) await logProject(db, actor, "delete", project, costLabel(project, cost.text, formatShekel(cost.amount)));
  return cost;
}

/** Puts a deleted cost back, same id and same place in the list. False when the project is gone or the data is not a cost. */
export async function restoreProjectCost(db: Db, projectId: string, cost: unknown, actor = ""): Promise<boolean> {
  const c = parseCost(cost);
  const project = await projects(db).get(projectId);
  if (!c || !project) return false;
  const { id, ...data } = c;
  await costs(db).set(id, { ...data, projectId });
  await touchProject(db, projectId);
  await logProject(db, actor, "add", project, costLabel(project, c.text, formatShekel(c.amount)));
  return true;
}

function parseCost(value: unknown): ProjectCost | undefined {
  const c = value as Partial<ProjectCost> | null;
  if (!c || typeof c.id !== "string" || c.id === "" || typeof c.text !== "string" || typeof c.createdAt !== "string") return undefined;
  if (typeof c.amount !== "number" || !Number.isInteger(c.amount)) return undefined;
  return { id: c.id, projectId: "", text: c.text.slice(0, MAX_ITEM_LENGTH), amount: c.amount, createdAt: c.createdAt };
}

export type AddItemResult =
  | { ok: true; item: ProjectItem }
  | { ok: false; notFound: true }
  | { ok: false; errors: ItemErrors };

export async function addProjectItem(
  db: Db,
  projectId: string,
  kind: Kind,
  input: ItemInput,
  now: Date = new Date(),
  actor = "",
): Promise<AddItemResult> {
  const project = await projects(db).get(projectId);
  if (!project) return { ok: false, notFound: true };
  const result = validateItem(kind, input);
  if (!result.ok) return result;
  const item = await items(db).create({
    ...result.value,
    projectId,
    kind,
    done: false,
    checked: false,
    createdAt: now.toISOString(),
  });
  await touchProject(db, projectId, now);
  await logProject(db, actor, "add", project, itemLabel(project, kind, item.text), [], now);
  return { ok: true, item: withStore(item) };
}

export type EditItemResult = { ok: true } | { ok: false; notFound: true } | { ok: false; errors: ItemErrors };

/** Changes text (and price and store for to-buy). The item keeps its place and its done state. */
export async function updateProjectItem(
  db: Db,
  projectId: string,
  id: string,
  input: ItemInput,
  actor = "",
  now: Date = new Date(),
): Promise<EditItemResult> {
  const item = await items(db).get(id);
  const project = await projects(db).get(projectId);
  if (!project || item?.projectId !== projectId) return { ok: false, notFound: true };
  const result = validateItem(item.kind, input);
  if (!result.ok) return result;
  await items(db).update(id, result.value);
  await touchProject(db, projectId, now);
  if (item.expenseId && item.done) await syncTickExpense(db, item.expenseId, project.name, result.value, actor, now);
  const before = withStore(item);
  const changes: Change[] = [];
  if (before.text !== result.value.text) changes.push({ field: "text", from: before.text, to: result.value.text });
  if (before.price !== result.value.price) changes.push({ field: "price", from: priceText(before.price), to: priceText(result.value.price) });
  if (before.storeId !== result.value.storeId) changes.push({ field: "store", from: before.storeId, to: result.value.storeId });
  if (changes.length > 0) await logProject(db, actor, "edit", project, itemLabel(project, item.kind, result.value.text), changes, now);
  return { ok: true };
}

const priceText = (price: number | null) => (price === null ? "" : formatShekel(price));

/** The fields of an item's edit form, as typed: price in shekels. */
export function itemFormValues(item: Pick<ProjectItem, "text" | "price" | "storeId">): { text: string; price: string; storeId: string } {
  return { text: item.text, price: item.price === null ? "" : String(item.price / 100), storeId: item.storeId };
}

/** Only touches an item that belongs to the given project. */
export async function setItemDone(db: Db, projectId: string, id: string, done: boolean, actor = "", now: Date = new Date()): Promise<void> {
  const item = await items(db).get(id);
  if (item?.projectId !== projectId) return;
  await items(db).update(id, done || !item.expenseId ? { done } : { done, expenseId: "" });
  await touchProject(db, projectId, now);
  // Unticking (the undo too) takes back the expense that the tick logged.
  if (!done && item.expenseId) await removeTickExpense(db, item.expenseId, actor);
  const project = await projects(db).get(projectId);
  if (project && item.done !== done) {
    const action = item.kind === "task" ? (done ? "done" : "undone") : done ? "tick" : "untick";
    await logProject(db, actor, action, project, itemLabel(project, item.kind, item.text));
  }
}

/** The note of the expense a bought project item logs (#912). */
export function projectExpenseNote(project: string, item: string): string {
  return `פרויקט: ${project} · ${item}`.slice(0, MAX_EXPENSE_NOTE);
}

/** Only the expense a tick made: category בית with a project note. */
function isTickExpense(expense: Expense | undefined): expense is Expense {
  return expense?.category === "בית" && expense.note.startsWith("פרויקט: ");
}

/** A bought item edited: its expense follows the new price and name (one purchase, one amount). */
async function syncTickExpense(
  db: Db,
  expenseId: string,
  projectName: string,
  value: Pick<ValidItem, "text" | "price">,
  actor: string,
  now: Date,
): Promise<void> {
  const expense = await getExpense(db, expenseId);
  if (!isTickExpense(expense)) return;
  const agorot = value.price ?? expense.amount;
  await updateExpense(
    db,
    expenseId,
    { amount: (agorot / 100).toFixed(2), category: expense.category, note: projectExpenseNote(projectName, value.text), date: expense.date },
    now,
    actor,
  );
}

async function removeTickExpense(db: Db, expenseId: string, actor: string): Promise<void> {
  if (isTickExpense(await getExpense(db, expenseId))) await deleteExpense(db, expenseId, actor);
}

const itemsOfExpense = (db: Db, expenseId: string) => items(db).list({ where: [{ field: "expenseId", op: "==", value: expenseId }] });

/** An expense edited in משרד: the project item it was logged from takes the new amount (one purchase, one amount). */
export async function syncItemsToExpense(db: Db, expense: Pick<Expense, "id" | "amount">, now: Date = new Date()): Promise<void> {
  for (const item of await itemsOfExpense(db, expense.id)) {
    if (!item.done || item.price === expense.amount) continue;
    await items(db).update(item.id, { price: expense.amount });
    await touchProject(db, item.projectId, now);
  }
}

/** An expense deleted in משרד: its project item goes back to unticked. It keeps the link, so an undo can tick it again. */
export async function untickItemsOfExpense(db: Db, expenseId: string, now: Date = new Date()): Promise<void> {
  for (const item of await itemsOfExpense(db, expenseId)) {
    if (!item.done) continue;
    await items(db).update(item.id, { done: false });
    await touchProject(db, item.projectId, now);
  }
}

/** An expense brought back (undo): the item that was unticked by its delete is ticked again, at the expense's amount. */
export async function retickItemsOfExpense(db: Db, expenseId: string, now: Date = new Date()): Promise<void> {
  const expense = await getExpense(db, expenseId);
  if (!expense) return;
  for (const item of await itemsOfExpense(db, expenseId)) {
    if (item.done) continue;
    await items(db).update(item.id, { done: true, price: expense.amount });
    await touchProject(db, item.projectId, now);
  }
}

export type BuyResult = { ok: true } | { ok: false; error: string } | { notFound: true };

/**
 * Ticks a to-buy item as bought and logs what was paid as an expense in משרד (#912): category בית, note
 * "פרויקט: <name> · <item>". The item's price becomes what was paid. Unticking it removes the expense.
 */
export async function buyProjectItem(db: Db, projectId: string, id: string, amountText: string, actor = "", now: Date = new Date()): Promise<BuyResult> {
  const item = await items(db).get(id);
  const project = await projects(db).get(projectId);
  if (item?.projectId !== projectId || item.kind !== "buy" || !project) return { notFound: true };
  if (item.done) return { ok: true };
  const agorot = parseAmountToAgorot(amountText.trim());
  if (agorot === undefined) return { ok: false, error: isTooBigAmount(amountText.trim()) ? ERRORS.priceTooBig : ERRORS.price };
  const added = await addExpense(db, actor, { amount: (agorot / 100).toFixed(2), category: "בית", note: projectExpenseNote(project.name, item.text) }, now);
  // The amount, category and note were checked above, so the expense is valid.
  const expenseId = (added as { expense: { id: string } }).expense.id;
  await items(db).update(id, { done: true, price: agorot, expenseId });
  await touchProject(db, projectId, now);
  await logProject(db, actor, "tick", project, itemLabel(project, item.kind, item.text), [], now);
  return { ok: true };
}

/** Only deletes an item that belongs to the given project. */
export async function deleteProjectItem(
  db: Db,
  projectId: string,
  id: string,
  actor = "",
): Promise<(ProjectItem & { expense?: Expense }) | undefined> {
  const item = await items(db).get(id);
  if (item?.projectId !== projectId) return undefined;
  await items(db).delete(id);
  // A bought item takes its office expense with it; the undo brings both back.
  let expense: Expense | undefined;
  if (item.expenseId && isTickExpense(await getExpense(db, item.expenseId))) expense = await deleteExpense(db, item.expenseId, actor);
  await touchProject(db, projectId);
  const project = await projects(db).get(projectId);
  if (project) await logProject(db, actor, "delete", project, itemLabel(project, item.kind, item.text));
  return expense ? { ...withStore(item), expense } : withStore(item);
}

/** Puts a deleted task or to-buy item back, same id, same state and same place. False when the project is gone or the data is not an item. */
export async function restoreProjectItem(db: Db, projectId: string, item: unknown, actor = ""): Promise<boolean> {
  const i = parseItem(item);
  const project = await projects(db).get(projectId);
  if (!i || !project) return false;
  const { id, ...data } = i;
  const expense = parseExpense((item as { expense?: unknown }).expense);
  if (expense && expense.id === i.expenseId) await restoreExpense(db, expense, actor);
  else if (i.expenseId) data.expenseId = "";
  await items(db).set(id, { ...data, projectId });
  await touchProject(db, projectId);
  await logProject(db, actor, "add", project, itemLabel(project, i.kind, i.text));
  return true;
}

function parseItem(value: unknown): ProjectItem | undefined {
  const i = value as Partial<ProjectItem> | null;
  if (!i || typeof i.id !== "string" || i.id === "" || typeof i.text !== "string" || typeof i.createdAt !== "string") return undefined;
  if (!isKind(String(i.kind))) return undefined;
  const price = i.price ?? null;
  if (price !== null && (typeof price !== "number" || !Number.isInteger(price))) return undefined;
  return {
    id: i.id,
    projectId: "",
    kind: i.kind as Kind,
    text: i.text.slice(0, MAX_ITEM_LENGTH),
    price: i.kind === "buy" ? price : null,
    storeId: typeof i.storeId === "string" ? i.storeId : "",
    done: i.done === true,
    checked: i.checked === true,
    ...(typeof i.expenseId === "string" && i.expenseId !== "" ? { expenseId: i.expenseId } : {}),
    createdAt: i.createdAt,
  };
}

/** Shown when the other person deleted the project (or just the line) while someone was typing. */
export const GONE_PROJECT = "הפרויקט נמחק. מה שהקלדתם נשאר כאן";
export const GONE_ITEM = "השורה נמחקה. מה שהקלדתם נשאר כאן";
