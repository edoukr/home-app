"use client";

import { useActionState } from "react";
import { BackLink } from "@/app/back-link";
import { LIMITS } from "@/lib/repairs";
import { saveRepair, type RepairFormState } from "./actions";

export function RepairForm({ initial, id }: { initial: { name: string; note: string }; id?: string }) {
  const [state, action, pending] = useActionState<RepairFormState, FormData>(saveRepair, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}
      <label className="field">
        <span>מה לתקן</span>
        <input name="name" defaultValue={v.name} placeholder="דלת חדר שינה חורקת" autoComplete="off" autoFocus={!id} required aria-invalid={!!e.name} />
        <small className="field-hint">עד {LIMITS.name} תווים</small>
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>
      <label className="field">
        <span>הערה (לא חובה)</span>
        <textarea name="note" defaultValue={v.note} rows={3} maxLength={LIMITS.note} aria-invalid={!!e.note} />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>
      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href="/chores" label="ביטול" className="text-button" />
    </form>
  );
}
