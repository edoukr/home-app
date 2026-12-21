"use client";

import { useActionState, useEffect, useState } from "react";
import { saveCostAction, type CostFormState } from "./actions";

/**
 * After the meal: one amount. Saving makes the expense. With an amount saved the block is one line
 * ("עלתה ₪450") and "שינוי"; the box shows only for a new amount or when changing it.
 * The save answer is the dark toast.
 */
export function CostForm({ mealId, value, line }: { mealId: string; value: string; line: string }) {
  const [state, action, pending] = useActionState<CostFormState, FormData>(saveCostAction, {});
  const [amount, setAmount] = useState(value);
  const [editing, setEditing] = useState(!line);
  const [seen, setSeen] = useState(state.saved);
  const [toast, setToast] = useState(false);
  if (state.saved !== seen) {
    setSeen(state.saved);
    setEditing(false);
    setToast(true);
  }
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(false), 5000);
    return () => clearTimeout(t);
  }, [toast, state.saved]);

  return (
    <section aria-label="עלות הארוחה">
      {line && !editing && (
        <p className="meal-cost-line">
          <span data-testid="meal-cost">{line}</span>
          <button type="button" className="text-button" onClick={() => setEditing(true)}>שינוי</button>
        </p>
      )}
      {(editing || !line) && (
        <form action={action} className="expense-form" aria-label="עלות הארוחה">
          <input type="hidden" name="mealId" value={mealId} />
          <label className="field">
            <span>כמה עלתה הארוחה (₪)</span>
            <input name="amount" inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} required aria-invalid={!!state.error} />
          </label>
          {state.error && <small className="field-error" role="alert">{state.error}</small>}
          <button className="button" type="submit" disabled={pending}>
            {pending ? "שומר…" : "שמירה"}
          </button>
        </form>
      )}
      {toast && (
        <>
          <div className="toast-spacer" aria-hidden="true" />
          <div className="toast" role="status" data-testid="meal-cost-toast">
            <span>נשמר, וההוצאה נרשמה</span>
            <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setToast(false)}>✕</button>
          </div>
        </>
      )}
    </section>
  );
}
