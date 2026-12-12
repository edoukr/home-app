"use client";

import { BackLink } from "@/app/back-link";
import { useSaveExit } from "@/app/use-save-exit";
import { useActionState, useState } from "react";
import { fillFromAverage, type BudgetHint } from "@/lib/budgets";
import { saveBudgetsAction, type BudgetFormState } from "./actions";

export function BudgetForm({
  categories,
  initial,
  hints,
  from,
}: {
  categories: readonly string[];
  initial: Record<string, string>;
  hints: Record<string, BudgetHint>;
  from?: string | null;
}) {
  const [state, action, pending] = useActionState<BudgetFormState, FormData>(saveBudgetsAction, {});
  useSaveExit(state.done);
  // Refilling replaces the inputs, so the form is re-keyed to take the new default values.
  const [filled, setFilled] = useState<{ values: Record<string, string>; version: number }>();
  const values = filled?.values ?? state.values ?? initial;
  const errors = state.errors ?? {};
  const canFill = Object.values(hints).some((h) => h.suggested !== undefined);

  return (
    <form action={action} className="expense-form" key={filled?.version ?? 0}>
      {from && <input type="hidden" name="from" value={from} />}
      {canFill && (
        <button
          type="button"
          className="button button-quiet"
          onClick={(e) => {
            // Keep what was typed in categories without a suggestion.
            const data = new FormData(e.currentTarget.form!);
            const typed = Object.fromEntries(categories.map((c) => [c, String(data.get(c) ?? "")]));
            setFilled({ values: fillFromAverage(hints, typed), version: (filled?.version ?? 0) + 1 });
          }}
        >
          מלאו לפי הממוצע
        </button>
      )}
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
          {hints[c]?.text && <small data-testid="budget-hint">{hints[c].text}</small>}
          {errors[c] && <small className="field-error" role="alert">{errors[c]}</small>}
        </label>
      ))}
      <button type="submit" className="button" disabled={pending}>שמירה</button>
      <BackLink href="/expenses" from={from} label="ביטול" />
    </form>
  );
}
