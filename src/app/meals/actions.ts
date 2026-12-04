"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addDish, addMeal, copyDishes, deleteMeal, removeDish, toggleIngredient, updateMeal, type MealErrors } from "@/lib/meals";
import { afterSave } from "@/lib/nav";

export type MealFormState = { errors?: MealErrors; values?: Record<string, string> };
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
    const result = await updateMeal(db, id, input);
    if (result.ok || "notFound" in result) {
      revalidatePath("/", "layout");
      redirect(result.ok ? afterSave(text(formData, "from"), `/meals/${id}`) : "/meals");
    }
    return { errors: result.errors, values };
  }
  const added = await addMeal(db, input);
  if (added.ok) {
    revalidatePath("/", "layout");
    redirect(`/meals/${added.meal.id}`);
  }
  return { errors: added.errors, values };
}

export async function deleteMealAction(formData: FormData) {
  await signedIn();
  await deleteMeal(getDb(), text(formData, "id"));
  revalidatePath("/", "layout");
  redirect("/meals");
}

export async function addDishAction(_prev: DishFormState, formData: FormData): Promise<DishFormState> {
  await signedIn();
  const result = await addDish(getDb(), text(formData, "mealId"), text(formData, "name"), text(formData, "ingredients"));
  if (!result.ok) return { error: result.error };
  revalidatePath("/", "layout");
  return { saved: Date.now() };
}

export async function removeDishAction(formData: FormData) {
  await signedIn();
  await removeDish(getDb(), text(formData, "mealId"), text(formData, "dishId"));
  revalidatePath("/", "layout");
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
