"use client";

import { useFormStatus } from "react-dom";
import { copyDishesAction } from "./actions";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className="button button-quiet" disabled={pending}>
      {pending ? "מעתיק…" : "העתקת מנות מארוחה אחרת"}
    </button>
  );
}

/** Copy the dishes of another meal. The button is off while saving, so a double tap copies once. */
export function CopyDishesForm({ mealId, meals }: { mealId: string; meals: { id: string; label: string }[] }) {
  return (
    <form action={copyDishesAction} className="expense-form" aria-label="העתקת מנות">
      <input type="hidden" name="mealId" value={mealId} />
      <label className="field">
        <span>מארוחה</span>
        <select name="fromId">
          {meals.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </label>
      <Submit />
    </form>
  );
}
