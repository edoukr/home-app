"use client";

import { useActionState } from "react";
import { BackLink } from "@/app/back-link";
import { LIMITS } from "@/lib/house-book";
import { saveAppliance, type ApplianceFormState } from "./actions";

export type ApplianceFormValues = {
  name: string;
  place: string;
  boughtOn: string;
  warrantyUntil: string;
  techName: string;
  techPhone: string;
  notes: string;
  maintTask: string;
  maintEvery: string;
};

export const EMPTY_VALUES: ApplianceFormValues = {
  name: "",
  place: "",
  boughtOn: "",
  warrantyUntil: "",
  techName: "",
  techPhone: "",
  notes: "",
  maintTask: "",
  maintEvery: "",
};

export function ApplianceForm({ initial, id }: { initial: ApplianceFormValues; id?: string }) {
  const [state, action, pending] = useActionState<ApplianceFormState, FormData>(saveAppliance, {});
  const v = (state.values as ApplianceFormValues | undefined) ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form" noValidate>
      {id && <input type="hidden" name="id" value={id} />}

      <label className="field">
        <span>מה זה</span>
        <input name="name" defaultValue={v.name} placeholder="מדיח כלים, מזגן סלון…" autoComplete="off" autoFocus={!id} aria-invalid={!!e.name} />
        <small className="field-hint">עד {LIMITS.name} תווים</small>
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <label className="field">
        <span>איפה בבית (לא חובה)</span>
        <input name="place" defaultValue={v.place} autoComplete="off" aria-invalid={!!e.place} />
        {e.place && <small className="field-error" role="alert">{e.place}</small>}
      </label>

      <label className="field">
        <span>תאריך קנייה (לא חובה)</span>
        <input name="boughtOn" defaultValue={v.boughtOn} placeholder="03/12/2025" autoComplete="off" aria-invalid={!!e.boughtOn} />
        {e.boughtOn && <small className="field-error" role="alert">{e.boughtOn}</small>}
      </label>

      <label className="field">
        <span>אחריות עד (לא חובה)</span>
        <input name="warrantyUntil" defaultValue={v.warrantyUntil} placeholder="03/12/2027 או שנתיים" autoComplete="off" aria-invalid={!!e.warrantyUntil} />
        <small className="field-hint">תאריך, או כמה זמן מתאריך הקנייה: שנה, שנתיים, 18 חודשים</small>
        {e.warrantyUntil && <small className="field-error" role="alert">{e.warrantyUntil}</small>}
      </label>

      <label className="field">
        <span>טכנאי (לא חובה)</span>
        <input name="techName" defaultValue={v.techName} autoComplete="off" aria-invalid={!!e.techName} />
        {e.techName && <small className="field-error" role="alert">{e.techName}</small>}
      </label>

      <label className="field">
        <span>טלפון של הטכנאי (לא חובה)</span>
        <input name="techPhone" type="tel" defaultValue={v.techPhone} placeholder="050-1234567" autoComplete="off" aria-invalid={!!e.techPhone} />
        {e.techPhone && <small className="field-error" role="alert">{e.techPhone}</small>}
      </label>

      <fieldset className="field">
        <legend>תחזוקה קבועה (לא חובה)</legend>
        <label className="field">
          <span>מה עושים</span>
          <input name="maintTask" defaultValue={v.maintTask} placeholder="החלפת פילטר" autoComplete="off" aria-invalid={!!e.maintTask} />
          {e.maintTask && <small className="field-error" role="alert">{e.maintTask}</small>}
        </label>
        <label className="field">
          <span>כל כמה חודשים</span>
          <input name="maintEvery" defaultValue={v.maintEvery} placeholder="3" autoComplete="off" aria-invalid={!!e.maintEvery} />
          <small className="field-hint">נוצרת מטלה בשירות שמזכירה את זה</small>
          {e.maintEvery && <small className="field-error" role="alert">{e.maintEvery}</small>}
        </label>
      </fieldset>

      <label className="field">
        <span>הערות (לא חובה)</span>
        <textarea name="notes" defaultValue={v.notes} rows={3} maxLength={LIMITS.notes} aria-invalid={!!e.notes} />
        {e.notes && <small className="field-error" role="alert">{e.notes}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href="/house-book" label="ביטול" className="text-button" />
    </form>
  );
}
