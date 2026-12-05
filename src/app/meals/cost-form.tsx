"use client";

import { useActionState } from "react";
import { saveCostAction, type CostFormState } from "./actions";

/** After the meal: one amount. Saving makes the expense. */
export function CostForm({ mealId, value }: { mealId: string; value: string }) {
  const [state, action, pending] = useActionState<CostFormState, FormData>(saveCostAction, {});
  return (
    <form action={action} className="expense-form" aria-label="עלות הארוחה">
      <input type="hidden" name="mealId" value={mealId} />
      <label className="field">
        <span>כמה עלתה הארוחה (₪)</span>
        <input name="amount" inputMode="decimal" autoComplete="off" defaultValue={value} required aria-invalid={!!state.error} />
      </label>
      {state.error && <small className="field-error" role="alert">{state.error}</small>}
      {state.saved && <small role="status">נשמר, וההוצאה נרשמה</small>}
      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
    </form>
  );
}
