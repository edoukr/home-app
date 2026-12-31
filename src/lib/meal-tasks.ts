import { randomUUID } from "node:crypto";
import {
  buildChores,
  buildDay,
  clock,
  dayOf,
  ensureSeeded,
  isFixed,
  LOG_WINDOW_MS,
  markDone,
  readChores,
  undoDone,
  weekLogRange,
  type Chore,
  type ChoreLog,
  type ChoresData,
  type DayData,
  type MealCard,
  type MealTaskDay,
  type Pause,
} from "@/lib/chores";
import { isPaused, loadPause } from "@/lib/chore-pause";
import type { Db, Doc } from "@/lib/db";
import { dayWhen, daysBetween, shiftDay, shortWeekday } from "@/lib/dates";
import { formatShekel } from "@/lib/expense-month";
import { isCategory, validateExpense, ERRORS as EXPENSE_ERRORS, type Expense } from "@/lib/expenses";
import { MAX_NAME_LENGTH } from "@/lib/inventory";
import { getMeal, normalizeName, splitMeals, type Meal } from "@/lib/meals";
import { SETTINGS_DOC } from "@/lib/settings";
import { GROCERIES } from "@/lib/shopping";

export const WHENS = ["twoDays", "dayBefore", "morning", "hourBefore"] as const;
export type When = (typeof WHENS)[number];
export const WHEN_LABELS: Record<When, string> = {
  twoDays: "יומיים לפני",
  dayBefore: "יום לפני",
  morning: "בבוקר",
  hourBefore: "שעה לפני",
};
/** Days from the meal day. "hourBefore" is the same day. */
const WHEN_SHIFT: Record<When, number> = { twoDays: -2, dayBefore: -1, morning: 0, hourBefore: 0 };

export const GROUPS = ["prep", "house"] as const;
export type Group = (typeof GROUPS)[number];

export const MAX_TASKS = 40;
export const TASK_ERRORS = {
  name: `צריך שם למשימה (עד ${MAX_NAME_LENGTH} תווים)`,
  when: "בוחרים מתי",
  tasks: `אפשר עד ${MAX_TASKS} משימות לארוחה`,
} as const;

/** What ticking a house task also did to a real chore, to put it back on untick. */
export type Linked = { choreId: string; logId: string; previous: number | null };

export type MealTask = {
  id: string;
  name: string;
  when: When;
  group: Group;
  /** ms since epoch when ticked, else null. */
  doneAt: number | null;
  linked: Linked | null;
};

/** The house defaults: one tap adds them. */
export const HOUSE_DEFAULTS: readonly { name: string; when: When }[] = [
  { name: "שירותים", when: "dayBefore" },
  { name: "שואב אבק", when: "dayBefore" },
  { name: "לפנות ולערוך שולחן", when: "morning" },
  { name: "מגבות נקיות", when: "morning" },
];

/** True when at least one of the house defaults is already on the meal's house list. */
export function hasHouseDefaults(tasks: readonly { name: string }[]): boolean {
  const names = new Set(HOUSE_DEFAULTS.map((d) => d.name));
  return tasks.some((t) => names.has(t.name));
}

/** True when every house default is already on the meal's house list. */
export function hasAllHouseDefaults(tasks: readonly { name: string }[]): boolean {
  const names = new Set(tasks.map((t) => t.name));
  return HOUSE_DEFAULTS.every((d) => names.has(d.name));
}

export function isWhen(value: string): value is When {
  return (WHENS as readonly string[]).includes(value);
}

export function isGroup(value: string): value is Group {
  return (GROUPS as readonly string[]).includes(value);
}

const tasksOf = (meal: Pick<Meal, "tasks">): MealTask[] => meal.tasks ?? [];

/** The calendar day (YYYY-MM-DD) a task is for. */
export function dueDate(meal: Pick<Meal, "date">, when: When): string {
  return shiftDay(meal.date, WHEN_SHIFT[when]);
}

/**
 * The day a task shows up. An open task whose day already passed (added late, or the phone
 * was not opened) is carried to today while the meal day is not over, so it is never lost.
 */
export function showDay(meal: Pick<Meal, "date">, task: Pick<MealTask, "when" | "doneAt">, today: string): string {
  const day = dueDate(meal, task.when);
  return day < today && task.doneAt === null && meal.date >= today ? today : day;
}

/** The id of the card in שירות: it carries the meal and the task. */
export function cardId(mealId: string, taskId: string): string {
  return `meal:${mealId}:${taskId}`;
}

/** Back from a card id. undefined for a normal chore id. */
export function parseCardId(id: string): { mealId: string; taskId: string } | undefined {
  const m = /^meal:([^:]+):([^:]+)$/.exec(id);
  return m ? { mealId: m[1], taskId: m[2] } : undefined;
}

// ---------- The meal page ----------

export type TaskView = { id: string; name: string; line: string; done: boolean; group: Group };

/** "יום לפני · מחר" / "בבוקר · יום שישי" / "יום לפני · 10/12", for the row. "today" is Asia/Jerusalem. */
export function taskLine(
  meal: Pick<Meal, "date">,
  task: Pick<MealTask, "when"> & { doneAt?: number | null },
  today: string = dayOf(clock()),
): string {
  const day = showDay(meal, { when: task.when, doneAt: task.doneAt ?? null }, today);
  const diff = daysBetween(today, day);
  // Same week (Sunday to Saturday): the weekday alone. Any other day shows its date too, like dayWhen.
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const sameWeek = diff >= -weekday && diff <= 6 - weekday;
  const when = diff >= 2 && sameWeek ? shortWeekday(day) : dayWhen(day, today);
  return `${WHEN_LABELS[task.when]} · ${when}`;
}

/** Tasks of one group, earliest day first (the order added inside a day). */
export function taskViews(meal: Pick<Meal, "date" | "tasks">, group: Group, today: string = dayOf(clock())): TaskView[] {
  return tasksOf(meal)
    .filter((t) => t.group === group)
    .map((t) => ({ t, day: showDay(meal, t, today) }))
    .sort((a, b) => a.day.localeCompare(b.day))
    .map(({ t }) => ({ id: t.id, name: t.name, line: taskLine(meal, t, today), done: t.doneAt !== null, group: t.group }));
}

/** Dishes with no prep task yet (a dish's prep task is named like the dish). */
export function dishesWithoutPrep<D extends { name: string }>(meal: Pick<Meal, "tasks"> & { dishes: readonly D[] }): D[] {
  const named = new Set(tasksOf(meal).filter((t) => t.group === "prep").map((t) => t.name.trim()));
  return meal.dishes.filter((d) => !named.has(d.name.trim()));
}

// ---------- Changing tasks ----------

export type TaskResult = { ok: true } | { ok: false; error: string };

const mealRepo = (db: Db) => db.repo<Meal>("meals");

/** Add tasks (that are not there yet, by name and group) in one write. */
async function addTasks(db: Db, mealId: string, group: Group, items: readonly { name: string; when: When }[]): Promise<TaskResult> {
  let tooMany = false;
  const found = await mealRepo(db).mutate(mealId, (m) => {
    const have = tasksOf(m);
    const names = new Set(have.filter((t) => t.group === group).map((t) => normalizeName(t.name)));
    const fresh: MealTask[] = [];
    for (const item of items) {
      const key = normalizeName(item.name);
      if (names.has(key)) continue;
      names.add(key);
      fresh.push({ id: randomUUID(), name: item.name, when: item.when, group, doneAt: null, linked: null });
    }
    tooMany = have.length + fresh.length > MAX_TASKS;
    return tooMany ? undefined : { tasks: [...have, ...fresh] };
  });
  if (!found) return { ok: false, error: TASK_ERRORS.name };
  return tooMany ? { ok: false, error: TASK_ERRORS.tasks } : { ok: true };
}

export async function addTask(db: Db, mealId: string, name: string, when: string, group: string): Promise<TaskResult> {
  const clean = name.trim().replace(/\s+/g, " ");
  if (!clean || clean.length > MAX_NAME_LENGTH) return { ok: false, error: TASK_ERRORS.name };
  if (!isWhen(when) || !isGroup(group)) return { ok: false, error: TASK_ERRORS.when };
  return addTasks(db, mealId, group, [{ name: clean, when }]);
}

/** One tap: a prep line named like the dish, for the morning of the meal. */
export async function addDishPrep(db: Db, mealId: string, dishId: string): Promise<TaskResult> {
  const dish = (await getMeal(db, mealId))?.dishes.find((d) => d.id === dishId);
  if (!dish) return { ok: false, error: TASK_ERRORS.name };
  return addTasks(db, mealId, "prep", [{ name: dish.name, when: "morning" }]);
}

export async function addHouseDefaults(db: Db, mealId: string): Promise<TaskResult> {
  return addTasks(db, mealId, "house", HOUSE_DEFAULTS);
}

export async function removeTask(db: Db, mealId: string, taskId: string): Promise<void> {
  await mealRepo(db).mutate(mealId, (m) => ({ tasks: tasksOf(m).filter((t) => t.id !== taskId) }));
}

// ---------- Ticking ----------

const logRepo = (db: Db) => db.repo<ChoreLog>("chore-log");

/** A house task that has the name of a real chore ticks that chore too. */
async function matchingChore(db: Db, name: string): Promise<Chore | undefined> {
  const key = normalizeName(name);
  return (await db.repo<Chore>("chores").list()).find((c) => !c.kind && !isFixed(c) && normalizeName(c.name) === key);
}

async function setTask(db: Db, mealId: string, taskId: string, patch: Partial<MealTask>): Promise<void> {
  await mealRepo(db).mutate(mealId, (m) => ({ tasks: tasksOf(m).map((t) => (t.id === taskId ? { ...t, ...patch } : t)) }));
}

/** Tick a task, from its page or its card. Also ticks the chore with the same name. */
export async function tickTask(db: Db, mealId: string, taskId: string, by: string, now: number = clock()) {
  const meal = await getMeal(db, mealId);
  const task = meal && tasksOf(meal).find((t) => t.id === taskId);
  if (!meal || !task || task.doneAt !== null) return undefined;
  const card = showDay(meal, task, dayOf(now)) === dayOf(now);
  const log = await logRepo(db).create({ choreId: cardId(mealId, taskId), doneAt: now, by, card, previous: null });
  const chore = await matchingChore(db, task.name);
  const done = chore && (await markDone(db, chore.id, by, now));
  const linked = chore && done ? { choreId: chore.id, logId: done.logId, previous: done.previous } : null;
  await setTask(db, mealId, taskId, { doneAt: now, linked });
  return { logId: log.id, previous: null };
}

/** Untick a task: the chore it ticked goes back too. */
export async function untickTask(db: Db, mealId: string, taskId: string): Promise<boolean> {
  const meal = await getMeal(db, mealId);
  const task = meal && tasksOf(meal).find((t) => t.id === taskId);
  if (!task || task.doneAt === null) return false;
  const logs = await logRepo(db).list({ where: [{ field: "choreId", op: "==", value: cardId(mealId, taskId) }] });
  // Ticking writes one log and unticking deletes it, so there is at most one.
  if (logs[0]) await logRepo(db).delete(logs[0].id);
  if (task.linked) await undoDone(db, task.linked.choreId, task.linked.logId, task.linked.previous);
  await setTask(db, mealId, taskId, { doneAt: null, linked: null });
  return true;
}

// ---------- The cards in שירות ----------

/** Tasks that fall on the day of `now`, soonest meal first. */
export function cardsOf(allMeals: readonly Meal[], now: number): MealCard[] {
  const today = dayOf(now);
  const meals = [...allMeals].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return meals.flatMap((m) =>
    tasksOf(m)
      .filter((t) => showDay(m, t, today) === today)
      .map((t) => ({ id: cardId(m.id, t.id), name: t.name, mealName: m.name, done: t.doneAt !== null })),
  );
}

export async function mealCards(db: Db, now: number = clock()): Promise<MealCard[]> {
  return cardsOf(await mealRepo(db).list(), now);
}

/** Tasks not ticked yet, with their day, for the "expected" view of days ahead. */
export function openTasksOf(allMeals: readonly Meal[]): MealTaskDay[] {
  const meals = [...allMeals].sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`));
  return meals.flatMap((m) =>
    tasksOf(m)
      .filter((t) => t.doneAt === null)
      .map((t) => ({ day: dueDate(m, t.when), id: cardId(m.id, t.id), name: t.name, mealName: m.name })),
  );
}

export async function openMealTasks(db: Db): Promise<MealTaskDay[]> {
  return openTasksOf(await mealRepo(db).list());
}

/** The chores data with the meal tasks of today as the first cards. The meals and the seed checks are read together. */
export async function loadToday(db: Db, now: number = clock()): Promise<ChoresData> {
  const [meals, , pause] = await Promise.all([mealRepo(db).list(), ensureSeeded(db, now), loadPause(db, now)]);
  return readChores(db, now, cardsOf(meals, now), isPaused(pause, dayOf(now)));
}

/**
 * The whole שירות screen in two rounds: the seed checks, then the chores list, the logs
 * (strip week and the last days) and the meals together. Everything else is derived in memory.
 */
export async function loadServiceDay(
  db: Db,
  day: string,
  now: number = clock(),
): Promise<{ data: DayData; live?: ChoresData; pause?: Pause }> {
  const [, pause] = await Promise.all([ensureSeeded(db, now), loadPause(db, now)]);
  const range = weekLogRange(day);
  const [chores, logs, meals] = await Promise.all([
    db.repo<Chore>("chores").list(),
    logRepo(db).list({ where: [{ field: "doneAt", op: ">=", value: Math.min(range.from, now - LOG_WINDOW_MS) }] }),
    mealRepo(db).list(),
  ]);
  const data = buildDay(day, now, chores, logs, day > dayOf(now) ? openTasksOf(meals) : [], pause);
  return data.kind === "today"
    ? { data, live: buildChores(chores, logs, now, cardsOf(meals, now), isPaused(pause, dayOf(now))), pause }
    : { data, pause };
}

// ---------- After the meal: what it cost ----------

/** The meal is over once its time has passed. */
export function isOver(meal: Meal, now: Date): boolean {
  return splitMeals([meal], now).past.length === 1;
}

/** The category of the meal expense: `mealCategory` in the household settings, else groceries. */
export async function mealCategory(db: Db): Promise<string> {
  const doc = await db.repo<Doc & { mealCategory?: unknown }>("settings").get(SETTINGS_DOC);
  const value = doc?.mealCategory;
  return typeof value === "string" && isCategory(value) ? value : GROCERIES;
}

export const COST_ERRORS = { amount: EXPENSE_ERRORS.amount, early: "אפשר לרשום עלות אחרי הארוחה" } as const;

export type CostResult = { ok: true } | { ok: false; notFound: true } | { ok: false; error: string };

/**
 * One amount after the meal. It makes an expense (payer = who saved) and the meal keeps the amount.
 * Saving again changes the same expense.
 */
export async function saveCost(db: Db, mealId: string, paidBy: string, amount: string, now: Date = new Date()): Promise<CostResult> {
  const meal = await getMeal(db, mealId);
  if (!meal) return { ok: false, notFound: true };
  if (!isOver(meal, now)) return { ok: false, error: COST_ERRORS.early };
  const valid = validateExpense({ amount, category: await mealCategory(db), note: meal.name }, now);
  if (!valid.ok) return { ok: false, error: COST_ERRORS.amount };
  const expenses = db.repo<Expense>("expenses");
  const old = meal.expenseId ? await expenses.get(meal.expenseId) : undefined;
  let expenseId: string;
  if (old) {
    await expenses.update(old.id, { amount: valid.value.amount, category: valid.value.category });
    expenseId = old.id;
  } else {
    expenseId = (await expenses.create({ ...valid.value, paidBy, createdAt: now.toISOString() })).id;
  }
  await mealRepo(db).mutate(mealId, () => ({ cost: valid.value.amount, expenseId }));
  return { ok: true };
}

/** What the amount field starts with: the saved cost as plain digits, or empty. */
export function costValue(meal: Pick<Meal, "cost">): string {
  return meal.cost ? String(meal.cost / 100) : "";
}

/** "עלתה ₪450", or empty. */
export function costText(meal: Pick<Meal, "cost">): string {
  return meal.cost ? `עלתה ${formatShekel(meal.cost)}` : "";
}
