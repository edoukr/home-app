"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import {
  addDish,
  addMeal,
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
  revalidatePath("/", "layout");
}

export type DishEditState = { error?: string; saved?: number };

/** Save a dish edited in place. */
export async function updateDishAction(_prev: DishEditState, formData: FormData): Promise<DishEditState> {
  await signedIn();
  const result = await updateDish(getDb(), text(formData, "mealId"), text(formData, "dishId"), text(formData, "name"), text(formData, "ingredients"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { saved: Date.now() };
}

/** Remove a dish; the client shows the toast from what comes back. */
export async function removeDishAction(mealId: string, dishId: string): Promise<UndoOffer | undefined> {
  const by = await emailOrLogin();
  const offer = await removeDishWithUndo(getDb(), mealId, dishId, by);
  revalidatePath("/", "layout");
  return offer;
}

/** "ביטול" on the removed-dish toast. */
export async function undoRemoveDishAction(undoId: string): Promise<void> {
  const by = await emailOrLogin();
  await undoRemoveDish(getDb(), undoId, by);
  revalidatePath("/", "layout");
}

export async function addDishAction(_prev: DishFormState, formData: FormData): Promise<DishFormState> {
  await signedIn();
  const result = await addDish(getDb(), text(formData, "mealId"), text(formData, "name"), text(formData, "ingredients"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { saved: Date.now() };
}

export async function toggleIngredientAction(formData: FormData) {
  await signedIn();
  await toggleIngredient(getDb(), text(formData, "mealId"), text(formData, "key"));
  revalidatePath("/", "layout");
}

export async function copyDishesAction(formData: FormData) {
  await signedIn();
  await copyDishes(getDb(), text(formData, "mealId"), text(formData, "fromId"));
  revalidatePath("/", "layout");
}

async function emailOrLogin(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}

export async function addTaskAction(formData: FormData) {
  await signedIn();
  await addTask(getDb(), text(formData, "mealId"), text(formData, "name"), text(formData, "when"), text(formData, "group"));
  revalidatePath("/", "layout");
}

export async function addDishPrepAction(formData: FormData) {
  await signedIn();
  await addDishPrep(getDb(), text(formData, "mealId"), text(formData, "dishId"));
  revalidatePath("/", "layout");
}

export async function addHouseDefaultsAction(formData: FormData) {
  await signedIn();
  await addHouseDefaults(getDb(), text(formData, "mealId"));
  revalidatePath("/", "layout");
}

export async function removeTaskAction(formData: FormData) {
  await signedIn();
  await removeTask(getDb(), text(formData, "mealId"), text(formData, "taskId"));
  revalidatePath("/", "layout");
}

/** Tick or untick from the meal page (the same as from the card in שירות). */
export async function toggleTaskAction(formData: FormData) {
  const by = await emailOrLogin();
  const [mealId, taskId] = [text(formData, "mealId"), text(formData, "taskId")];
  if (text(formData, "done") === "1") await untickTask(getDb(), mealId, taskId);
  else await tickTask(getDb(), mealId, taskId, by);
  revalidatePath("/", "layout");
}

export type CostFormState = { error?: string; saved?: number };

export async function saveCostAction(_prev: CostFormState, formData: FormData): Promise<CostFormState> {
  const by = await emailOrLogin();
  const result = await saveCost(getDb(), text(formData, "mealId"), by, text(formData, "amount"));
  if (!result.ok) return { error: "error" in result ? result.error : COST_ERRORS.early };
  revalidatePath("/", "layout");
  return { saved: Date.now() };
}
