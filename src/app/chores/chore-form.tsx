"use client";

import { useActionState, useState } from "react";
import { BackLink } from "@/app/back-link";
import { EFFORTS, EFFORT_LABELS, PICKABLE_WEEKDAYS, PRESETS, WEEKDAY_NAMES } from "@/lib/chores";
import { saveChore, type ChoreFormState } from "./actions";

/** `weekday` is set (even as "") only for a chore with its own day. */
export type ChoreFormValues = { name: string; intervalDays: string; effort: string; minutes: string; weekday?: string };

export function ChoreForm({
  initial,
  id,
  from,
  backHref,
}: {
  initial: ChoreFormValues;
  id?: string;
  from: string | null;
  backHref: string;
}) {
  const [state, action, pending] = useActionState<ChoreFormState, FormData>(saveChore, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  const [days, setDays] = useState(v.intervalDays);
  const fixed = initial.weekday !== undefined;

  return (
    <form action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>שם המטלה</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={60} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      {fixed ? (
        <>
          <input type="hidden" name="intervalDays" value={days} />
          <input type="hidden" name="effort" value={v.effort} />
          <fieldset className="field">
            <legend>יום בשבוע</legend>
            <div className="chips">
              {PICKABLE_WEEKDAYS.map((d) => (
                <label key={d} className="chip">
                  <input type="radio" name="weekday" value={d} defaultChecked={v.weekday === String(d)} required />
                  <span>{WEEKDAY_NAMES[d]}</span>
                </label>
              ))}
            </div>
            {e.weekday && <small className="field-error" role="alert">{e.weekday}</small>}
          </fieldset>
        </>
      ) : (
        <>
      <fieldset className="field">
        <legend>כל כמה זמן</legend>
        <div className="chips">
          {PRESETS.map((p) => (
            <button
              key={p.days}
              type="button"
              className="chip-btn"
              aria-pressed={days === String(p.days)}
              onClick={() => setDays(String(p.days))}
            >
              {p.label}
            </button>
          ))}
        </div>
        <label className="field">
          <span>מספר ימים</span>
          <input
            name="intervalDays"
            inputMode="numeric"
            autoComplete="off"
            value={days}
            onChange={(ev) => setDays(ev.target.value)}
            aria-invalid={!!e.intervalDays}
          />
        </label>
        {e.intervalDays && <small className="field-error" role="alert">{e.intervalDays}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>גודל</legend>
        <div className="chips">
          {EFFORTS.map((f) => (
            <label key={f} className="chip">
              <input type="radio" name="effort" value={f} defaultChecked={v.effort === f} required />
              <span>{EFFORT_LABELS[f]}</span>
            </label>
          ))}
        </div>
        {e.effort && <small className="field-error" role="alert">{e.effort}</small>}
      </fieldset>
        </>
      )}

      <label className="field">
        <span>דקות (לא חובה)</span>
        <input name="minutes" defaultValue={v.minutes} inputMode="numeric" autoComplete="off" aria-invalid={!!e.minutes} />
        {e.minutes && <small className="field-error" role="alert">{e.minutes}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href={backHref} from={from} label="ביטול" className="text-button" />
    </form>
  );
}
