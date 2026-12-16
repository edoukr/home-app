"use client";

import { useActionState, useEffect, useRef } from "react";
import { addDishAction, type DishFormState } from "./actions";

/** One dish: a name and its ingredients, one per line or comma separated. Clears after saving. */
export function DishForm({ mealId, open }: { mealId: string; open: boolean }) {
  const [state, action, pending] = useActionState<DishFormState, FormData>(addDishAction, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved) form.current?.reset();
  }, [state.saved]);

  return (
    <details className="add-more" open={open || undefined}>
    <summary>+ מנה</summary>
    <form ref={form} action={action} noValidate className="expense-form" aria-label="מנה חדשה">
      <input type="hidden" name="mealId" value={mealId} />
      <label className="field">
        <span>שם המנה</span>
        <input name="name" autoComplete="off" required maxLength={80} aria-invalid={!!state.error} />
      </label>
      <label className="field">
        <span>מרכיבים (שורה לכל אחד, או עם פסיקים)</span>
        <textarea name="ingredients" rows={4} aria-describedby="ingredients-hint" />
        <small className="field-hint" id="ingredients-hint">אפשר לכתוב כמות לפני או אחרי: 6 ביצים, שמן ליטר</small>
      </label>
      {state.error && <small className="field-error" role="alert">{state.error}</small>}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "הוספה"}
      </button>
    </form>
    </details>
  );
}
