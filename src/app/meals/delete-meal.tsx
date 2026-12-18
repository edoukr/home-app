"use client";

import { useActionState } from "react";
import { useSaveExit } from "@/app/use-save-exit";
import { deleteMealAction, type MealFormState } from "./actions";

/** "מחיקת הארוחה": no question; the list shows a dark toast with "ביטול" for a few seconds. */
export function DeleteMeal({ id }: { id: string }) {
  const [state, action, pending] = useActionState<MealFormState, FormData>(deleteMealAction, {});
  useSaveExit(state.done, true);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button type="submit" className="text-button text-button-danger" disabled={pending}>מחיקת הארוחה</button>
    </form>
  );
}
