"use client";

import { useActionState } from "react";
import type { Payer } from "@/lib/users";
import { saveRiseupAccountAction, type AccountFormState } from "./actions";

export function RiseupAccountForm({ owner, people }: { owner: string; people: Payer[] }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(saveRiseupAccountAction, {});
  return (
    <form action={action} className="expense-form" key={owner}>
      <label className="field">
        <span>של מי החשבון ברייזאפ</span>
        <select name="account" defaultValue={state.value ?? owner} aria-invalid={!!state.error}>
          {people.map((p) => <option key={p.email} value={p.email}>{p.name}</option>)}
        </select>
        <small className="field-hint">השם שמופיע ליד כל עדכון בהיסטוריית העדכונים</small>
        {state.error && <small className="field-error" role="alert">{state.error}</small>}
      </label>
      <button type="submit" className="button button-quiet" disabled={pending}>שמירה</button>
      {state.saved && <p className="copy-status" role="status">נשמר</p>}
    </form>
  );
}
