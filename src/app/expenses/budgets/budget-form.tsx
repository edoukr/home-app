"use client";

import { BackLink } from "@/app/back-link";
import { useSaveExit } from "@/app/use-save-exit";
import { useActionState, useEffect, useRef, useState } from "react";
import { LOADED_PREFIX, fillFromAverage, type BudgetHint } from "@/lib/budgets";
import { guardAction } from "@/lib/action-failure";
import { CATEGORIES } from "@/lib/expenses";
import { SaveFailure } from "@/app/save-failure";
import { saveBudgetsAction, type BudgetFormState } from "./actions";

const guarded = guardAction<BudgetFormState>(saveBudgetsAction, (fd, failure) => ({
  failure,
  values: Object.fromEntries(CATEGORIES.map((c) => [c, String(fd.get(c) ?? "")])),
}));

export function BudgetForm({
  categories,
  initial,
  saved,
  hints,
  placeholders,
  from,
}: {
  categories: readonly string[];
  initial: Record<string, string>;
  /** What is stored now (not the average prefill): the base the server compares against. */
  saved: Record<string, string>;
  hints: Record<string, BudgetHint>;
  /** Grey text in an empty box: the average when nothing is saved yet. */
  placeholders: Record<string, string>;
  from?: string | null;
}) {
  const [state, action, pending] = useActionState<BudgetFormState, FormData>(guarded, {});
  useSaveExit(state.done);
  // Refilling replaces the inputs, so the form is re-keyed to take the new default values.
  const [filled, setFilled] = useState<{ values: Record<string, string>; version: number }>();
  const values = filled?.values ?? state.values ?? initial;
  const errors = state.errors ?? {};
  const formRef = useRef<HTMLFormElement>(null);
  // After a failed save, bring the first error into view and move focus to it.
  useEffect(() => {
    if (!state.errors) return;
    const first = formRef.current?.querySelector<HTMLElement>(".field-error");
    if (!first) return;
    first.tabIndex = -1;
    first.scrollIntoView({ block: "center" });
    first.focus({ preventScroll: true });
  }, [state]);
  const canFill = Object.values(hints).some((h) => h.suggested !== undefined);

  return (
    <form ref={formRef} action={action} className="expense-form" key={filled?.version ?? 0}>
      {from && <input type="hidden" name="from" value={from} />}
      {categories.map((c) => (
        <input key={c} type="hidden" name={LOADED_PREFIX + c} value={saved[c] ?? ""} readOnly />
      ))}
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
              placeholder={placeholders[c] ?? "ללא תקציב"}
              defaultValue={values[c] ?? ""}
              aria-invalid={!!errors[c]}
            />
          </span>
          {hints[c]?.text && <small data-testid="budget-hint">{hints[c].text}</small>}
          {errors[c] && <small className="field-error" role="alert">{errors[c]}</small>}
        </label>
      ))}
      <button type="submit" className="button" disabled={pending}>{pending ? "שומר…" : "שמירה"}</button>
      {state.failure && !pending && <SaveFailure kind={state.failure} />}
      <BackLink href="/expenses" from={from} label="ביטול" />
    </form>
  );
}
