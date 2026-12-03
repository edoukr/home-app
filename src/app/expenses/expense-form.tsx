"use client";

import { useActionState } from "react";
import { saveExpense, type FormState } from "./actions";

export function ExpenseForm({ categories, today }: { categories: readonly string[]; today: string }) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveExpense, {});
  const v = state.values ?? {};
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form" key={state.saved ? "saved" : "editing"}>
      {state.saved && (
        <p className="success" role="status">ההוצאה נשמרה</p>
      )}

      <label className="field">
        <span>סכום (₪)</span>
        <input
          name="amount"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          defaultValue={v.amount}
          aria-invalid={!!e.amount}
          required
        />
        {e.amount && <small className="field-error" role="alert">{e.amount}</small>}
      </label>

      <fieldset className="field">
        <legend>קטגוריה</legend>
        <div className="chips">
          {categories.map((c) => (
            <label key={c} className="chip">
              <input type="radio" name="category" value={c} defaultChecked={v.category === c} required />
              <span>{c}</span>
            </label>
          ))}
        </div>
        {e.category && <small className="field-error" role="alert">{e.category}</small>}
      </fieldset>

      <label className="field">
        <span>הערה (לא חובה)</span>
        <input name="note" maxLength={200} defaultValue={v.note} autoComplete="off" />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <label className="field">
        <span>תאריך</span>
        <input name="date" type="date" defaultValue={v.date || today} required />
        {e.date && <small className="field-error" role="alert">{e.date}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירת הוצאה"}
      </button>
    </form>
  );
}
