"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { endPause, savePause, type PauseErrors } from "@/lib/chore-pause";
import {
  addChore,
  clock,
  deleteChore,
  restoreChore,
  markDone,
  markDoneOn,
  parseLastDone,
  restoreOrderChore,
  skipToday,
  undoDone,
  undoLog,
  undoToday,
  unskip,
  updateChore,
  type ChoreField,
  type DoneResult,
} from "@/lib/chores";
import { getDb } from "@/lib/db";
import { parseCardId, tickTask, untickTask } from "@/lib/meal-tasks";
import { afterSave } from "@/lib/nav";
import { saveOrder } from "@/lib/order-day";

export type ChoreFormState = {
  errors?: Partial<Record<ChoreField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

/** `already`: the other person had already ticked it, so there is nothing to undo. No name: chores never say who (PRODUCT.md). */
export type DoneState = { logId: string; previous: number | null; already?: true } | null;

async function email(): Promise<string | undefined> {
  return (await auth())?.user?.email ?? undefined;
}

/** The chore lists and the home card: not the whole layout, which re-fetches every link in view. */
function revalidateChores() {
  for (const path of ["/chores", "/chores/all", "/meals", "/"]) revalidatePath(path);
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** Tap = done. Returns what the toast needs to undo it. */
export async function doneAction(id: string): Promise<DoneState> {
  const by = await email();
  if (!by) return null;
  const meal = parseCardId(id);
  const result: DoneResult | undefined = meal ? await tickTask(getDb(), meal.mealId, meal.taskId, by) : await markDone(getDb(), id, by);
  revalidateChores();
  if (!result) return null;
  if (result.by && result.by !== by) return { logId: result.logId, previous: result.previous, already: true };
  return { logId: result.logId, previous: result.previous };
}

export async function undoAction(id: string, logId: string, previous: number | null): Promise<void> {
  if (!(await email())) return;
  const meal = parseCardId(id);
  if (meal) await untickTask(getDb(), meal.mealId, meal.taskId);
  else await undoDone(getDb(), id, logId, typeof previous === "number" ? previous : null, await email());
  revalidateChores();
}

/** Tap a checked chore again: untick today's tap. */
export async function undoTodayAction(id: string): Promise<void> {
  if (!(await email())) return;
  const meal = parseCardId(id);
  if (meal) await untickTask(getDb(), meal.mealId, meal.taskId);
  else await undoToday(getDb(), id, undefined, await email());
  revalidateChores();
}

/** "ביטול" on a line of the day list: remove that one log. */
export async function undoLogAction(logId: string): Promise<void> {
  const by = await email();
  if (!by) return;
  await undoLog(getDb(), String(logId), by);
  revalidateChores();
}

/** "נעשה עוד משהו ביום הזה": record a forgotten chore on an earlier day. */
export async function doneOnAction(choreId: string, day: string): Promise<void> {
  const by = await email();
  if (!by) return;
  await markDoneOn(getDb(), String(choreId), String(day), by);
  revalidateChores();
}

export async function saveChore(_prev: ChoreFormState, formData: FormData): Promise<ChoreFormState> {
  const values = Object.fromEntries(["name", "intervalDays", "effort", "minutes"].map((k) => [k, text(formData, k)]));
  values.heavy = formData.has("heavy") ? "on" : "";
  if (formData.has("weekday")) values.weekday = formData.getAll("weekday").map(String).filter(Boolean).join(",");
  if (!(await email())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const to = afterSave(text(formData, "from"), "/chores/all");
  const db = getDb();
  const actor = (await email()) ?? "";
  const result = id ? await updateChore(db, id, values, actor) : await addChore(db, values, undefined, actor, parseLastDone(formData.get("last")));
  // Not revalidated when gone: that would re-render this edit page, which no longer exists.
  if ("notFound" in result) return { errors: { name: "המטלה נמחקה בינתיים" }, values };
  if (result.ok) {
    revalidatePath("/", "layout");
    redirect(to, RedirectType.replace);
  }
  return { errors: result.errors, values };
}

export type OrderState = { ok: true } | { ok: false; errors: Record<string, string> };

/** "הוזמן": one expense per store with an amount, then the order chore is done. */
export async function orderAction(choreId: string, amounts: Record<string, string>): Promise<OrderState> {
  const by = await email();
  if (!by) return { ok: false, errors: { "": "צריך להתחבר מחדש" } };
  const clean = Object.fromEntries(Object.entries(amounts ?? {}).map(([k, v]) => [k, String(v)]));
  const result = await saveOrder(getDb(), choreId, by, clean);
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    return { ok: true };
  }
  return { ok: false, errors: result.errors };
}

/** "לא היום": hide a chore card for today. Returns false when it is not a chore. */
export async function skipAction(id: string): Promise<boolean> {
  if (!(await email()) || parseCardId(id)) return false;
  const ok = await skipToday(getDb(), id);
  revalidatePath("/", "layout");
  return ok;
}

export async function unskipAction(id: string): Promise<void> {
  if (!(await email())) return;
  await unskip(getDb(), id);
  revalidatePath("/", "layout");
}

export type PauseFormState = { errors?: PauseErrors; values?: { from: string; to: string } };

/** Start the "we're away" pause, or change it. */
export async function savePauseAction(_prev: PauseFormState, formData: FormData): Promise<PauseFormState> {
  const values = { from: text(formData, "from"), to: text(formData, "to") };
  if (!(await email())) return { errors: { from: "צריך להתחבר מחדש" }, values };
  const result = await savePause(getDb(), values);
  if (!result.ok) return { errors: result.errors, values };
  revalidatePath("/", "layout");
  redirect("/chores", RedirectType.replace);
}

/** "חזרנו": end the pause today. */
export async function endPauseAction(): Promise<void> {
  if (!(await email())) redirect("/login");
  await endPause(getDb());
  revalidatePath("/", "layout");
  redirect("/chores", RedirectType.replace);
}

/** "להחזיר": the supermarket order day, after it was deleted. */
export async function restoreOrderAction(): Promise<void> {
  if (!(await email())) redirect("/login");
  await restoreOrderChore(getDb(), clock());
  revalidatePath("/", "layout");
}

export async function deleteChoreAction(formData: FormData): Promise<void> {
  if (!(await email())) redirect("/login");
  const id = text(formData, "id");
  await deleteChore(getDb(), id, (await email()) ?? "");
  revalidatePath("/", "layout");
  // The list shows "<name> נמחקה · בטל".
  redirect(`/chores/all?deleted=${encodeURIComponent(id)}`, RedirectType.replace);
}

/** "בטל" on the delete toast: the chore comes back with its history. */
export async function restoreChoreAction(formData: FormData): Promise<void> {
  if (!(await email())) redirect("/login");
  await restoreChore(getDb(), text(formData, "id"), (await email()) ?? "");
  revalidatePath("/", "layout");
  redirect("/chores/all", RedirectType.replace);
}
