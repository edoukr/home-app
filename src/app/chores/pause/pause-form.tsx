"use client";

import { useActionState, useRef } from "react";
import { savePauseAction, type PauseFormState } from "../actions";

/** "2026-12-18" to "18/12/2026". */
const toDisplay = (iso: string) => iso.split("-").reverse().join("/");
/** "18/12/2026" to "2026-12-18", or "" when it is not in that form (the picker then starts empty). */
const toIso = (text: string) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  return m ? `${m[3]}-${m[2]}-${m[1]}` : "";
};

function DateField({ name, label, value, placeholder, error }: { name: string; label: string; value: string; placeholder: string; error?: string }) {
  const text = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="field">
      <label htmlFor={`pause-${name}`}>{label}</label>
      {/* Typed text works with any keyboard (digits only are fine: 18122026). The picker fills it in. */}
      <input id={`pause-${name}`} ref={text} name={name} defaultValue={value} inputMode="text" placeholder={placeholder} autoComplete="off" aria-invalid={!!error} />
      <button
        type="button"
        className="chip-btn"
        onClick={() => {
          if (picker.current) picker.current.value = toIso(text.current?.value ?? "");
          picker.current?.showPicker?.();
        }}
      >
        בחירה מהלוח
      </button>
      {/* Only a picker: the chosen date is shown by us, in he-IL. */}
      <input
        ref={picker}
        type="date"
        className="date-picker"
        aria-label="לוח שנה"
        tabIndex={-1}
        onChange={(ev) => {
          if (ev.target.value && text.current) text.current.value = toDisplay(ev.target.value);
        }}
      />
      {error && <small className="field-error" role="alert">{error}</small>}
    </div>
  );
}

/** First and last day away: typed (any keyboard) or picked. Shown as DD/MM/YYYY, never in the phone's own order. */
export function PauseForm({ initial, editing }: { initial: { from: string; to: string }; editing: boolean }) {
  const [state, action, pending] = useActionState<PauseFormState, FormData>(savePauseAction, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};

  return (
    <form action={action} className="expense-form">
      <DateField name="from" label="מתי יוצאים" value={v.from} placeholder="11/12/2026" error={e.from} />
      <DateField name="to" label="מתי חוזרים (היום האחרון בחוץ)" value={v.to} placeholder="18/12/2026" error={e.to} />
      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : editing ? "שמירה" : "מתחילים הפסקה"}
      </button>
    </form>
  );
}
