"use client";

import { useActionState, useState } from "react";
import { BackLink } from "@/app/back-link";
import { PICKABLE_WEEKDAYS, PRESETS, WEEKDAY_NAMES, isPreset } from "@/lib/chores";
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
  const [other, setOther] = useState(v.intervalDays !== "" && !isPreset(v.intervalDays));
  const heavy = state.values ? state.values.heavy === "on" : v.effort === "heavy";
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

      <input type="hidden" name="effort" value={v.effort} />
      <input type="hidden" name="minutes" value={v.minutes} />

      {fixed ? (
        <>
          <input type="hidden" name="intervalDays" value={days} />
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
        <fieldset className="field">
          <legend>כל כמה זמן</legend>
          <div className="chips">
            {PRESETS.map((p) => (
              <button
                key={p.days}
                type="button"
                className="chip-btn"
                aria-pressed={!other && days === String(p.days)}
                onClick={() => {
                  setOther(false);
                  setDays(String(p.days));
                }}
              >
                {p.label}
              </button>
            ))}
            <button
              type="button"
              className="chip-btn"
              aria-pressed={other}
              onClick={() => {
                if (!other) setDays("");
                setOther(true);
              }}
            >
              אחר...
            </button>
          </div>
          {other ? (
            <label className="field">
              <span>כל כמה ימים</span>
              <input
                name="intervalDays"
                inputMode="numeric"
                autoComplete="off"
                autoFocus
                value={days}
                onChange={(ev) => setDays(ev.target.value)}
                aria-invalid={!!e.intervalDays}
              />
            </label>
          ) : (
            <input type="hidden" name="intervalDays" value={days} />
          )}
          {e.intervalDays && <small className="field-error" role="alert">{e.intervalDays}</small>}
        </fieldset>
      )}

      {id && (
        <div>
          <label className="chip">
            <input type="checkbox" name="heavy" defaultChecked={heavy} />
            <span>משימה גדולה</span>
          </label>
          <small className="chore-sub">לא יותר ממשימה גדולה אחת ביום</small>
        </div>
      )}

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href={backHref} from={from} label="ביטול" className="text-button" />
    </form>
  );
}
