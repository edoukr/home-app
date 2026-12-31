"use client";

import Link from "next/link";
import { useActionState, useRef, useState } from "react";
import { formatDate, weekdayHint } from "@/lib/dates";
import { scalePreviewByDish } from "@/lib/meal-amounts";
import { useSaveExit } from "@/app/use-save-exit";
import { useFieldErrors } from "@/app/use-field-errors";
import { saveMeal, type MealFormState } from "./actions";

// Same as MAX_GUESTS in src/lib/meals.ts (that file is server only).
const MAX_GUESTS = 99;

export type MealValues = { name: string; date: string; time: string; guests: string };

/** Name, date (our own DD/MM/YYYY text; the native picker only picks), time (24h text) and guests (stepper). */
export function MealForm({
  initial,
  id,
  from,
  cancelHref,
  today,
  dishes = [],
}: {
  initial: MealValues;
  id?: string;
  from?: string | null;
  cancelHref: string;
  /** Today (YYYY-MM-DD, Asia/Jerusalem), for the day hint under the date. */
  today: string;
  /** The dishes of the meal (edit only): lines with an amount can be scaled to the new guests. */
  dishes?: { name: string; ingredients: string[] }[];
}) {
  const [state, action, pending] = useActionState<MealFormState, FormData>(saveMeal, {});
  useSaveExit(state.done);
  const v = state.values ?? initial;
  const { e, onChange: clearOnChange, clear } = useFieldErrors(state, state.errors);
  const [date, setDate] = useState(v.date);
  const [guests, setGuests] = useState(Math.min(MAX_GUESTS, Math.max(1, Number(v.guests) || 1)));
  const picker = useRef<HTMLInputElement>(null);
  // Asked once, when the count differs from what the meal was planned for and amounts were typed.
  const startGuests = Number(initial.guests);
  const groups = id && guests !== startGuests ? scalePreviewByDish(dishes, startGuests, guests) : [];

  return (
    <form action={action} onChange={clearOnChange} noValidate className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>שם הארוחה</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={80} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <div className="field">
        <label htmlFor="meal-date">תאריך</label>
        <div className="meal-date">
          <input
            id="meal-date"
            name="date"
            value={date}
            onChange={(ev) => setDate(ev.target.value)}
            inputMode="decimal"
            placeholder="11/12/2026"
            autoComplete="off"
            aria-invalid={!!e.date}
          />
          <button type="button" className="button button-quiet" onClick={() => picker.current?.showPicker?.()}>
            בחירה
          </button>
          <input
            ref={picker}
            type="date"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(ev) => {
              if (!ev.target.value) return;
              setDate(formatDate(ev.target.value));
              clear("date");
            }}
          />
        </div>
        {weekdayHint(date, today) && <small className="field-hint" data-testid="date-weekday">{weekdayHint(date, today)}</small>}
        {e.date && <small className="field-error" role="alert">{e.date}</small>}
      </div>

      <label className="field">
        <span>שעה</span>
        <input name="time" defaultValue={v.time} inputMode="numeric" placeholder="20:00" autoComplete="off" aria-invalid={!!e.time} />
        {e.time && <small className="field-error" role="alert">{e.time}</small>}
      </label>

      <div className="field" role="group" aria-label="כמה אורחים">
        <span>כמה אנשים</span>
        <div className="meal-stepper">
          <button type="button" className="step-btn" aria-label="פחות אנשים" disabled={guests <= 1} onClick={() => setGuests(guests - 1)}>−</button>
          <output aria-live="polite">{guests}</output>
          <button type="button" className="step-btn" aria-label="עוד אדם" disabled={guests >= MAX_GUESTS} onClick={() => setGuests(guests + 1)}>+</button>
          <input type="hidden" name="guests" value={guests} />
        </div>
        {e.guests && <small className="field-error" role="alert">{e.guests}</small>}
      </div>

      {groups.length > 0 ? (
        <section className="field" aria-label="עדכון כמויות" data-testid="scale-ask">
          <strong>{`לעדכן כמויות ל-${guests} אנשים?`}</strong>
          {groups.map((g, gi) => (
            <div key={`${gi}-${g.dish}`} role="group" aria-label={g.dish} data-testid="scale-dish">
              <small className="field-hint">{g.dish}</small>
              <ul className="inv-list">
                {g.changes.map((c, i) => (
                  <li key={`${i}-${c.name}`} className="meal-ing-row">
                    <span className="meal-name">{c.name}</span>
                    <span className="inv-sub">{`${c.from} ← ${c.to}`}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <button className="button button-quiet" type="submit" name="scale" value="keep" disabled={pending}>להשאיר</button>
          <button className="button" type="submit" name="scale" value="update" disabled={pending}>
            {pending ? "שומר…" : "לעדכן"}
          </button>
        </section>
      ) : (
        <button className="button" type="submit" disabled={pending}>
          {pending ? "שומר…" : "שמירה"}
        </button>
      )}
      <Link href={cancelHref} className="text-button">ביטול</Link>
    </form>
  );
}
