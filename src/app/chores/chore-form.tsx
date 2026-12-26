"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { BackLink } from "@/app/back-link";
import { MAX_NAME_LENGTH, PICKABLE_WEEKDAYS, PRESETS, WEEKDAY_NAMES, isPreset } from "@/lib/chores";
import { saveChore, type ChoreFormState } from "./actions";

/** `weekday` is set (even as "") only for a chore with its own days: a list like "0,3". */
export type ChoreFormValues = { name: string; intervalDays: string; effort: string; minutes: string; weekday?: string };

const LAST_CHIPS = [
  ["today", "היום"],
  ["week", "לפני שבוע"],
  ["never", "מזמן"],
] as const;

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
  const [last, setLast] = useState("never");
  const [days, setDays] = useState(v.intervalDays);
  const [fixed, setFixed] = useState(v.weekday !== undefined);
  const [other, setOther] = useState(v.weekday === undefined && v.intervalDays !== "" && !isPreset(v.intervalDays));
  /** Focus the days field only after a tap on "אחר...", never when the screen opens. */
  const [focusDays, setFocusDays] = useState(false);
  const heavy = state.values ? state.values.heavy === "on" : v.effort === "heavy";
  /** A chore with its own day still keeps a number of days, for the list order. */
  const fixedDays = /^\d+$/.test(days) ? days : "7";

  return (
    <form action={action} className="expense-form" noValidate>
      {id && <input type="hidden" name="id" value={id} />}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>שם המטלה</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} aria-invalid={!!e.name} />
        <small className="field-hint">עד {MAX_NAME_LENGTH} תווים</small>
        {e.name && (
          <small className="field-error" role="alert">
            {e.name}
            {state.duplicate && (
              <>
                {" · "}
                <Link href={`/chores/${state.duplicate.id}/edit${from ? `?from=${encodeURIComponent(from)}` : ""}`} className="text-button">לפתוח ←</Link>
              </>
            )}
          </small>
        )}
      </label>

      <input type="hidden" name="effort" value={v.effort} />
      <input type="hidden" name="minutes" value={v.minutes} />

      <fieldset className="field">
        <legend>כל כמה זמן</legend>
        <div className="chips">
          {PRESETS.map((p) => (
            <button
              key={p.days}
              type="button"
              className="chip-btn"
              aria-pressed={!fixed && !other && days === String(p.days)}
              onClick={() => {
                setFixed(false);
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
            aria-pressed={fixed}
            onClick={() => {
              setFixed(true);
              setOther(false);
              setDays(fixedDays);
            }}
          >
            ביום קבוע
          </button>
          <button
            type="button"
            className="chip-btn"
            aria-pressed={!fixed && other}
            onClick={() => {
              if (fixed || !other) setDays("");
              setFixed(false);
              setOther(true);
              setFocusDays(true);
            }}
          >
            אחר...
          </button>
        </div>
        {fixed && (
          <div className="field">
            <span>ימים בשבוע (אפשר כמה)</span>
            {/* Sent even when no day is ticked, so the server can say "pick a day". */}
            <input type="hidden" name="weekday" value="" />
            <div className="chips" role="group" aria-label="ימים בשבוע">
              {PICKABLE_WEEKDAYS.map((d) => (
                <label key={d} className="chip">
                  <input type="checkbox" name="weekday" value={d} defaultChecked={(v.weekday ?? "").split(",").includes(String(d))} />
                  <span>{WEEKDAY_NAMES[d]}</span>
                </label>
              ))}
            </div>
            {e.weekday && <small className="field-error" role="alert">{e.weekday}</small>}
          </div>
        )}
        {!fixed && other ? (
          <label className="field">
            <span>כל כמה ימים</span>
            <input
              name="intervalDays"
              inputMode="numeric"
              autoComplete="off"
              autoFocus={focusDays}
              value={days}
              onChange={(ev) => setDays(ev.target.value)}
              aria-invalid={!!e.intervalDays}
            />
          </label>
        ) : (
          <input type="hidden" name="intervalDays" value={fixed ? fixedDays : days} />
        )}
        {e.intervalDays && <small className="field-error" role="alert">{e.intervalDays}</small>}
      </fieldset>

      {!id && (
        <fieldset className="field">
          <legend>מתי נעשתה לאחרונה?</legend>
          <input type="hidden" name="last" value={last} />
          <div className="chips">
            {LAST_CHIPS.map(([key, label]) => (
              <button key={key} type="button" className="chip-btn" aria-pressed={last === key} onClick={() => setLast(key)}>
                {label}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      {id && (
        <div>
          <label className="chip">
            <input type="checkbox" name="heavy" defaultChecked={heavy} />
            <span>משימה גדולה</span>
          </label>
          <small className="chore-sub chore-sub-block">לא יותר ממשימה גדולה אחת ביום</small>
        </div>
      )}

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href={backHref} from={from} label="ביטול" className="text-button" />
    </form>
  );
}
