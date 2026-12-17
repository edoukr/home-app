"use client";

import { useActionState, useRef, useState } from "react";
import { SaveStatus, useFocusOnError } from "./save-status";
import { resetSettingsAction, saveSettingsAction, type SettingsFormState } from "./actions";

/** One state for both buttons, so a reset also clears what a save left behind. */
async function submit(prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  return formData.get("intent") === "reset" ? resetSettingsAction() : saveSettingsAction(prev, formData);
}

type Props = { soonDays: number; windowDays: number };

export function SettingsForm({ soonDays, windowDays }: Props) {
  const [state, action, pending] = useActionState<SettingsFormState, FormData>(submit, {});
  // Kept here, not in the keyed form, so "מתקדם" stays open after a save.
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const values = state.values ?? { soonDays: String(soonDays), windowDays: String(windowDays) };
  const errors = state.errors ?? {};
  const form = useRef<HTMLFormElement>(null);
  useFocusOnError(form, errors, ["soonDays", "windowDays"]);
  return (
    <>
      <form ref={form} action={action} className="expense-form" key={`${soonDays}-${windowDays}`}>
        <label className="field">
          <span>להכניס לרשימה מה שייגמר בתוך כמה ימים</span>
          <input name="soonDays" inputMode="numeric" autoComplete="off" defaultValue={values.soonDays} aria-invalid={!!errors.soonDays} />
          <small className="field-hint">למשל 3: מה שצפוי להיגמר בשלושת הימים הקרובים עולה לרשימה. 1 עד 14. ברירת מחדל: 3</small>
          {errors.soonDays && <small className="field-error" role="alert">{errors.soonDays}</small>}
        </label>
        <details className="more" open={advancedOpen || !!errors.windowDays} onToggle={(e) => setAdvancedOpen(e.currentTarget.open)}>
          <summary>מתקדם</summary>
          <label className="field">
            <span>כמה ימים אחורה להסתכל כדי להבין כמה מהר נגמר</span>
            <input name="windowDays" inputMode="numeric" autoComplete="off" defaultValue={values.windowDays} aria-invalid={!!errors.windowDays} />
            <small className="field-hint">רוב האנשים לא צריכים לשנות. 14 עד 180. ברירת מחדל: 60</small>
            {errors.windowDays && <small className="field-error" role="alert">{errors.windowDays}</small>}
          </label>
        </details>
        <button type="submit" className="button" disabled={pending}>שמירה</button>
        <SaveStatus pending={pending} saved={!!state.saved} />
      </form>
      {asking ? (
        <form action={(formData) => { setAsking(false); action(formData); }} className="confirm" role="alertdialog" aria-label="אישור איפוס">
          <input type="hidden" name="intent" value="reset" />
          <strong>לחזור ל-3 ימים ול-60 ימים? המספרים ששמרתם יימחקו.</strong>
          <button type="submit" className="button button-danger">כן, לאפס</button>
          <button type="button" className="text-button" onClick={() => setAsking(false)}>לא, להשאיר</button>
        </form>
      ) : (
        <button type="button" className="text-button" onClick={() => setAsking(true)}>חזרה לברירות מחדל</button>
      )}
      {state.reset && <p className="copy-status" role="status">חזר לברירות מחדל</p>}
    </>
  );
}
