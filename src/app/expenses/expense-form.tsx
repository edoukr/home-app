"use client";

import { BackLink } from "@/app/back-link";
import { OpenTimer } from "@/app/open-timer";
import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { dateText, formatDate, shiftDay } from "@/lib/dates";
import type { CategoryHints } from "@/lib/category-hints";
import { categoryForNote } from "@/lib/category-hints";
import { saveExpense, type FormState } from "./actions";

export type ExpenseValues = { amount: string; category: string; note: string; date: string };

export function ExpenseForm({
  categories,
  initial,
  today,
  id,
  hints,
  from,
  pastDate,
}: {
  /** New expense from a past month: its last day is the starting date and replaces היום/אתמול. */
  pastDate?: string;
  /** Where to return after saving (validated). */
  from?: string | null;
  categories: readonly string[];
  initial: ExpenseValues;
  /** Today's date (YYYY-MM-DD, Asia/Jerusalem). */
  today: string;
  /** Set when editing. */
  id?: string;
  /** New expense only: common categories first, pre-select, pick from the note. */
  hints?: CategoryHints;
}) {
  const [state, action, pending] = useActionState<FormState, FormData>(saveExpense, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  const [date, setDate] = useState(v.date);
  const [category, setCategory] = useState(v.category || hints?.preselect || "");
  const picked = useRef(!!v.category); // true once the user chose a category by hand
  const picker = useRef<HTMLInputElement>(null);
  const yesterday = shiftDay(today, -1);
  const other = pastDate ? date !== pastDate : date !== today && date !== yesterday;
  const formRef = useRef<HTMLFormElement>(null);
  // After a failed save, bring the first message into view and move focus to it.
  useEffect(() => {
    if (!state.gone && !state.errors) return;
    const first = formRef.current?.querySelector<HTMLElement>('[data-testid="gone"], .field-error');
    if (!first) return;
    first.tabIndex = -1;
    first.scrollIntoView({ block: "center" });
    first.focus({ preventScroll: true });
  }, [state]);

  return (
    <form ref={formRef} action={action} className="expense-form" noValidate>
      {state.gone && (
        <div className="confirm" role="alert" data-testid="gone">
          <p><strong>ההוצאה נמחקה בינתיים</strong></p>
          <button className="button" type="submit" name="asNew" value="1" disabled={pending}>
            לשמור כהוצאה חדשה
          </button>
        </div>
      )}
      {!id && <OpenTimer />}
      {id && <input type="hidden" name="id" value={id} />}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>סכום (₪)</span>
        <span className="amount-box">
          <span aria-hidden="true">₪</span>
          <input
            name="amount"
            inputMode="decimal"
            autoComplete="off"
            placeholder="0.00"
            defaultValue={v.amount}
            aria-invalid={!!e.amount}
            autoFocus={!id}
          />
        </span>
        {e.amount && <small className="field-error" role="alert">{e.amount}</small>}
      </label>

      <fieldset className="field">
        <legend>קטגוריה</legend>
        <div className="chips">
          {(hints?.ordered ?? categories).map((c) => (
            // The key includes the checked state so the radio is re-created with the right
            // default: React's form reset after an action restores the first-render value.
            <label key={`${c}:${category === c}`} className="chip">
              <input
                type="radio"
                name="category"
                value={c}
                defaultChecked={category === c}
                onChange={() => {
                  picked.current = true;
                  setCategory(c);
                }}
              />
              <span>{c}</span>
            </label>
          ))}
        </div>
        {e.category && <small className="field-error" role="alert">{e.category}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>מתי</legend>
        <input type="hidden" name="date" value={date} />
        <div className="chips">
          {pastDate ? (
            <button type="button" className="chip-btn" aria-pressed={date === pastDate} onClick={() => setDate(pastDate)}>
              {formatDate(pastDate).slice(0, 5)}
            </button>
          ) : (
            <>
              <button type="button" className="chip-btn" aria-pressed={date === today} onClick={() => setDate(today)}>
                היום
              </button>
              <button type="button" className="chip-btn" aria-pressed={date === yesterday} onClick={() => setDate(yesterday)}>
                אתמול
              </button>
            </>
          )}
          <button
            type="button"
            className="chip-btn"
            aria-pressed={other}
            onClick={() => picker.current?.showPicker?.()}
          >
            תאריך אחר
          </button>
          {/* Only a picker: the chosen date is shown by us, in he-IL. */}
          <input
            ref={picker}
            type="date"
            className="date-picker"
            aria-label="תאריך"
            tabIndex={-1}
            value={date}
            max={today}
            onChange={(ev) => ev.target.value && setDate(ev.target.value)}
          />
        </div>
        {other && <small data-testid="date-text">{dateText(date, today)}</small>}
        {e.date && <small className="field-error" role="alert">{e.date}</small>}
      </fieldset>

      <label className="field">
        <span>הערה (לא חובה)</span>
        <input
          name="note"
          maxLength={200}
          defaultValue={v.note}
          autoComplete="off"
          onChange={(ev) => {
            if (!hints || picked.current) return;
            const match = categoryForNote(ev.target.value, hints.notes);
            if (match) setCategory(match);
          }}
        />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href="/expenses" from={from} label="ביטול" className="text-button" />
    </form>
  );
}
