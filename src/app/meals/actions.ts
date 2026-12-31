"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import {
  addDish,
  addMeal,
  confirmMealList,
  copyDishes,
  deleteMealWithUndo,
  removeDishWithUndo,
  toggleIngredient,
  undoDeleteMeal,
  undoRemoveDish,
  updateDish,
  updateMeal,
  type MealErrors,
  type UndoOffer,
} from "@/lib/meals";
import {
  addDishPrep,
  addHouseDefaults,
  addTask,
  COST_ERRORS,
  removeTask,
  saveCost,
  tickTask,
  untickTask,
} from "@/lib/meal-tasks";
import { afterSave } from "@/lib/nav";

/** `done`: a saved edit's next screen (the client picks back or replace). */
export type MealFormState = { errors?: MealErrors; values?: Record<string, string>; done?: string };
export type DishFormState = { error?: string; saved?: number };

/**
 * Refresh only what shows meal data: the meal page, the meals list, the shopping list and the home page.
 * `chores` when a task changed (the card in שירות), `pantry` when stock lines may change.
 * Without `mealId` (undo toasts) every meal page is refreshed.
 */
function revalidateMeal(mealId?: string, more: { chores?: boolean; pantry?: boolean } = {}) {
  if (mealId) revalidatePath(`/meals/${mealId}`);
  else revalidatePath("/meals/[id]", "page");
  const paths = ["/meals", "/inventory/shopping", "/"];
  if (more.pantry) paths.push("/inventory");
  if (more.chores) paths.push("/chores");
  for (const p of paths) revalidatePath(p);
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

async function signedIn() {
  if (!(await auth())?.user?.email) redirect("/login");
}

/** Create (no `id`) or edit (with `id`). Create goes to the meal page; edit goes back to where it came from. */
export async function saveMeal(_prev: MealFormState, formData: FormData): Promise<MealFormState> {
  await signedIn();
  const values = Object.fromEntries(["name", "date", "time", "guests"].map((k) => [k, text(formData, k)]));
  const input = { name: values.name, date: values.date, time: values.time, guests: values.guests };
  const id = text(formData, "id");
  const db = getDb();
  if (id) {
    const result = await updateMeal(db, id, input, text(formData, "scale") === "update");
    if (result.ok || "notFound" in result) {
      revalidatePath("/", "layout");
      if (result.ok) return { done: afterSave(text(formData, "from"), `/meals/${id}`) };
      redirect("/meals", RedirectType.replace);
    }
    return { errors: result.errors, values };
  }
  const added = await addMeal(db, input);
  if (added.ok) {
    revalidatePath("/", "layout");
    redirect(`/meals/${added.meal.id}`, RedirectType.replace);
  }
  return { errors: added.errors, values };
}

export async function deleteMealAction(_prev: MealFormState, formData: FormData): Promise<MealFormState> {
  const by = await emailOrLogin();
  const offer = await deleteMealWithUndo(getDb(), text(formData, "id"), by);
  // No revalidate here: it would re-render the meal page as "not found" before the client leaves it.
  // The client loads the list fresh instead. The list shows the undo toast from these two query values.
  return { done: offer ? `/meals?undo=${offer.undoId}&gone=${encodeURIComponent(offer.text)}` : "/meals" };
}

/** "ביטול" on the delete toast. */
export async function undoDeleteMealAction(undoId: string): Promise<void> {
  const by = await emailOrLogin();
  await undoDeleteMeal(getDb(), undoId, by);
  revalidateMeal(undefined, { chores: true, pantry: true });
}

export type DishEditState = { error?: string; saved?: number };

/** Save a dish edited in place. */
export async function updateDishAction(_prev: DishEditState, formData: FormData): Promise<DishEditState> {
  await signedIn();
  const result = await updateDish(getDb(), text(formData, "mealId"), text(formData, "dishId"), text(formData, "name"), text(formData, "ingredients"));
  if (!result.ok) return { error: result.error };
  revalidateMeal(text(formData, "mealId"), { pantry: true });
  return { saved: Date.now() };
}

/** Remove a dish; the client shows the toast from what comes back. */
export async function removeDishAction(mealId: string, dishId: string): Promise<UndoOffer | undefined> {
  const by = await emailOrLogin();
  const offer = await removeDishWithUndo(getDb(), mealId, dishId, by);
  revalidateMeal(mealId, { pantry: true });
  return offer;
}

/** "ביטול" on the removed-dish toast. */
export async function undoRemoveDishAction(undoId: string): Promise<void> {
  const by = await emailOrLogin();
  await undoRemoveDish(getDb(), undoId, by);
  revalidateMeal(undefined, { pantry: true });
}

export async function addDishAction(_prev: DishFormState, formData: FormData): Promise<DishFormState> {
  await signedIn();
  const result = await addDish(getDb(), text(formData, "mealId"), text(formData, "name"), text(formData, "ingredients"));
  if (!result.ok) return { error: result.error };
  revalidateMeal(text(formData, "mealId"), { pantry: true });
  return { saved: Date.now() };
}

export async function toggleIngredientAction(formData: FormData) {
  await signedIn();
  await toggleIngredient(getDb(), text(formData, "mealId"), text(formData, "key"));
  revalidateMeal(text(formData, "mealId"));
}

/** "הוספה לרשימה": send the ticked, missing ingredients to the shopping list. */
export async function confirmMealListAction(formData: FormData) {
  await signedIn();
  await confirmMealList(getDb(), text(formData, "mealId"));
  revalidateMeal(text(formData, "mealId"));
}

export async function copyDishesAction(formData: FormData) {
  await signedIn();
  await copyDishes(getDb(), text(formData, "mealId"), text(formData, "fromId"));
  revalidateMeal(text(formData, "mealId"), { pantry: true });
}

async function emailOrLogin(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}

export type TaskFormState = { error?: string; saved?: number };

export async function addTaskAction(_prev: TaskFormState, formData: FormData): Promise<TaskFormState> {
  await signedIn();
  const result = await addTask(getDb(), text(formData, "mealId"), text(formData, "name"), text(formData, "when"), text(formData, "group"));
  if (!result.ok) return { error: result.error };
  revalidateMeal(text(formData, "mealId"), { chores: true });
  return { saved: Date.now() };
}

export async function addDishPrepAction(formData: FormData) {
  await signedIn();
  await addDishPrep(getDb(), text(formData, "mealId"), text(formData, "dishId"));
  revalidateMeal(text(formData, "mealId"), { chores: true });
}

export async function addHouseDefaultsAction(formData: FormData) {
  await signedIn();
  await addHouseDefaults(getDb(), text(formData, "mealId"));
  revalidateMeal(text(formData, "mealId"), { chores: true });
}

export async function removeTaskAction(formData: FormData) {
  await signedIn();
  await removeTask(getDb(), text(formData, "mealId"), text(formData, "taskId"));
  revalidateMeal(text(formData, "mealId"), { chores: true });
}

/** Tick or untick from the meal page (the same as from the card in שירות). */
export async function toggleTaskAction(formData: FormData) {
  const by = await emailOrLogin();
  const [mealId, taskId] = [text(formData, "mealId"), text(formData, "taskId")];
  if (text(formData, "done") === "1") await untickTask(getDb(), mealId, taskId);
  else await tickTask(getDb(), mealId, taskId, by);
  revalidateMeal(mealId, { chores: true });
}

export type CostFormState = { error?: string; saved?: number };

export async function saveCostAction(_prev: CostFormState, formData: FormData): Promise<CostFormState> {
  const by = await emailOrLogin();
  const result = await saveCost(getDb(), text(formData, "mealId"), by, text(formData, "amount"));
  if (!result.ok) return { error: "error" in result ? result.error : COST_ERRORS.early };
  revalidateMeal(text(formData, "mealId"));
  return { saved: Date.now() };
}
