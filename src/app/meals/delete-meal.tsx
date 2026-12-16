"use client";

import { useActionState } from "react";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { useSaveExit } from "@/app/use-save-exit";
import { deleteMealAction, type MealFormState } from "./actions";

/** "מחיקת הארוחה" with a confirm. After it, back goes to the page before the meal, not to the list again. */
export function DeleteMeal({ id }: { id: string }) {
  const [state, action] = useActionState<MealFormState, FormData>(deleteMealAction, {});
  useSaveExit(state.done, true);
  return <ConfirmDelete action={action} fields={{ id }} label="מחיקת הארוחה" question="למחוק את הארוחה?" />;
}
