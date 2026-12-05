"use client";

import { useActionState } from "react";
import { resetSettingsAction, saveSettingsAction, type SettingsFormState } from "./actions";

type Props = { soonDays: number; windowDays: number };

export function SettingsForm({ soonDays, windowDays }: Props) {
  const [state, action, pending] = useActionState<SettingsFormState, FormData>(saveSettingsAction, {});
  const values = state.values ?? { soonDays: String(soonDays), windowDays: String(windowDays) };
  const errors = state.errors ?? {};
  return (
    <>
      <form action={action} className="expense-form" key={`${soonDays}-${windowDays}`}>
        <label className="field">
          <span>להכניס לרשימה מה שייגמר בתוך כמה ימים</span>
          <input name="soonDays" inputMode="numeric" autoComplete="off" defaultValue={values.soonDays} aria-invalid={!!errors.soonDays} />
          <small className="field-hint">למשל 3: מה שצפוי להיגמר בשלושת הימים הקרובים עולה לרשימה. 1 עד 14. ברירת מחדל: 3</small>
          {errors.soonDays && <small className="field-error" role="alert">{errors.soonDays}</small>}
        </label>
        <details className="more" open={!!errors.windowDays}>
          <summary>מתקדם</summary>
          <label className="field">
            <span>כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר</span>
            <input name="windowDays" inputMode="numeric" autoComplete="off" defaultValue={values.windowDays} aria-invalid={!!errors.windowDays} />
            <small className="field-hint">רוב האנשים לא צריכים לשנות. 14 עד 180. ברירת מחדל: 60</small>
            {errors.windowDays && <small className="field-error" role="alert">{errors.windowDays}</small>}
          </label>
        </details>
        <button type="submit" className="button" disabled={pending}>שמירה</button>
        {state.saved && <p className="copy-status" role="status">נשמר</p>}
      </form>
      <form action={resetSettingsAction}>
        <button type="submit" className="text-button">חזרה לברירות מחדל</button>
      </form>
    </>
  );
}
