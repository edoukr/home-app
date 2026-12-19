"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { endPause, savePause, type PauseErrors } from "@/lib/chore-pause";
import {
  addChore,
  clock,
  deleteChore,
  markDone,
  markDoneOn,
  parseLastDone,
  restoreOrderChore,
  skipToday,
  undoDone,
  restoreLog,
  undoLogFull,
  undoneText,
  undoToday,
  unskip,
  updateChore,
  type ChoreField,
  type DoneResult,
} from "@/lib/chores";
import { getDb } from "@/lib/db";
import { parseCardId, tickTask, untickTask } from "@/lib/meal-tasks";
import { afterSave, withSaved } from "@/lib/nav";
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

/** "ביטול" on a line of the day list: remove that one log. Says what money went with it, so the toast can bring it back. */
export async function undoLogAction(logId: string, name = ""): Promise<{ text: string; undone: unknown } | undefined> {
  const by = await email();
  if (!by) return undefined;
  const undone = await undoLogFull(getDb(), String(logId), by);
  revalidateChores();
  const text = undone ? undoneText(String(name), undone.expenses) : undefined;
  if (!undone || !text) return undefined;
  revalidatePath("/expenses", "layout");
  return { text, undone };
}

/** The toast's "ביטול" after an order was undone: the log and its expenses come back. */
export async function restoreLogAction(undone: unknown): Promise<void> {
  const by = await email();
  if (!by) return;
  if (await restoreLog(getDb(), undone, by)) {
    revalidateChores();
    revalidatePath("/expenses", "layout");
  }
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
    redirect(withSaved(to, result.chore.id), RedirectType.replace);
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
  revalidateChores();
  return ok;
}

export async function unskipAction(id: string): Promise<void> {
  if (!(await email())) return;
  await unskip(getDb(), id);
  revalidateChores();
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
  await deleteChore(getDb(), text(formData, "id"), (await email()) ?? "");
  revalidatePath("/", "layout");
  redirect(afterSave(text(formData, "from"), "/chores/all"), RedirectType.replace);
}
