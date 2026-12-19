"use client";

import { useActionState } from "react";
import { savePauseAction, type PauseFormState } from "../actions";

/** First and last day away, typed as DD/MM/YYYY (the phone's own date order is never used). */
export function PauseForm({ initial, editing }: { initial: { from: string; to: string }; editing: boolean }) {
  const [state, action, pending] = useActionState<PauseFormState, FormData>(savePauseAction, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form">
      <label className="field">
        <span>מתי יוצאים</span>
        <input name="from" defaultValue={v.from} inputMode="numeric" placeholder="יום/חודש/שנה" autoComplete="off" aria-invalid={!!e.from} />
        {e.from && <small className="field-error" role="alert">{e.from}</small>}
      </label>
      <label className="field">
        <span>מתי חוזרים (היום האחרון בחוץ)</span>
        <input name="to" defaultValue={v.to} inputMode="numeric" placeholder="יום/חודש/שנה" autoComplete="off" aria-invalid={!!e.to} />
        {e.to && <small className="field-error" role="alert">{e.to}</small>}
      </label>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : editing ? "שמירה" : "מתחילים הפסקה"}
      </button>
    </form>
  );
}
