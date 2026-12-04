"use client";

import { useActionState } from "react";
import { saveRiseupAccountAction, type AccountFormState } from "./actions";

export function RiseupAccountForm({ account }: { account: string }) {
  const [state, action, pending] = useActionState<AccountFormState, FormData>(saveRiseupAccountAction, {});
  return (
    <form action={action} className="expense-form" key={account}>
      <label className="field">
        <span>של מי החשבון בריסאפ</span>
        <input name="account" autoComplete="off" maxLength={20} defaultValue={state.value ?? account} aria-invalid={!!state.error} />
        <small className="field-hint">השם שמופיע ליד כל עדכון בהיסטוריית העדכונים</small>
        {state.error && <small className="field-error" role="alert">{state.error}</small>}
      </label>
      <button type="submit" className="button button-quiet" disabled={pending}>שמירת שם</button>
      {state.saved && <p className="copy-status" role="status">נשמר</p>}
    </form>
  );
}
