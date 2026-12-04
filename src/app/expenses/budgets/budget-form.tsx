"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveBudgetsAction, type BudgetFormState } from "./actions";

export function BudgetForm({ categories, initial }: { categories: readonly string[]; initial: Record<string, string> }) {
  const [state, action, pending] = useActionState<BudgetFormState, FormData>(saveBudgetsAction, {});
  const values = state.values ?? initial;
  const errors = state.errors ?? {};

  return (
    <form action={action} className="expense-form">
      {categories.map((c) => (
        <label key={c} className="field">
          <span>{c}</span>
          <span className="amount-box">
            <span aria-hidden="true">₪</span>
            <input
              name={c}
              inputMode="decimal"
              autoComplete="off"
              placeholder="ללא תקציב"
              defaultValue={values[c] ?? ""}
              aria-invalid={!!errors[c]}
            />
          </span>
          {errors[c] && <small className="field-error" role="alert">{errors[c]}</small>}
        </label>
      ))}
      <button type="submit" className="button" disabled={pending}>שמירה</button>
      <Link href="/expenses" className="back">ביטול</Link>
    </form>
  );
}
