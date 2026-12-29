"use client";

import { BackLink } from "@/app/back-link";
import { useActionState, useEffect, useRef, useState } from "react";
import { ERRORS, MAX_NAME_LENGTH, MAX_NOTE_LENGTH, STATUSES } from "@/lib/projects";
import { saveProject, type ProjectFormState } from "./actions";

/** `budget` in shekels as text; `date0`.. are the stage dates (DD/MM/YYYY), in stage order. */
export type ProjectValues = Record<string, string> & { name: string; status: string; note: string; budget: string };

const FIELDS = ["name", "status", "note", "budget", ...STATUSES.map((_, i) => `date${i}`)];

export function ProjectForm({
  statuses,
  initial,
  id,
  cancelHref,
}: {
  statuses: readonly string[];
  initial: ProjectValues;
  id?: string;
  cancelHref: string;
}) {
  const [state, action, pending] = useActionState<ProjectFormState, FormData>(saveProject, {});
  const v = state.values ?? initial;
  const e = state.errors ?? {};
  // Stages after the chosen one have no date field: a date typed there would be dropped on save.
  const [picked, setPicked] = useState(v.status);
  const reached = statuses.indexOf(picked);
  const [nameFull, setNameFull] = useState(v.name.length >= MAX_NAME_LENGTH);
  const [noteFull, setNoteFull] = useState(v.note.length >= MAX_NOTE_LENGTH);

  // After a refused save the button is far below the message: bring it into view.
  const noteRef = useRef<HTMLParagraphElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (noteRef.current) {
      noteRef.current.scrollIntoView({ block: "center" });
      noteRef.current.focus();
      return;
    }
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state]);

  return (
    // A new `version` (someone else saved first) remounts the form with their values.
    <form ref={formRef} action={action} className="expense-form proj-form" key={v.version}>
      {e.version && <p ref={noteRef} tabIndex={-1} className="field-error" role="alert" data-testid="stale-note">{e.version}</p>}
      {id && <input type="hidden" name="id" value={id} />}
      {id && FIELDS.map((k) => <input key={k} type="hidden" name={`base_${k}`} defaultValue={v[`base_${k}`] ?? initial[k] ?? ""} />)}
      {id && <input type="hidden" name="version" defaultValue={v.version ?? ""} />}

      <label className="field">
        <span>שם הפרויקט</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={MAX_NAME_LENGTH} onInput={(ev) => setNameFull(ev.currentTarget.value.length >= MAX_NAME_LENGTH)} aria-invalid={!!e.name} />
        {nameFull && !e.name && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_NAME_LENGTH} תווים</small>}
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <fieldset className="field">
        <legend>סטטוס</legend>
        <div className="chips">
          {statuses.map((s) => (
            <label key={s} className="chip">
              <input type="radio" name="status" value={s} defaultChecked={v.status === s} onChange={() => setPicked(s)} required />
              <span>{s}</span>
            </label>
          ))}
        </div>
        {e.status && <small className="field-error" role="alert">{e.status}</small>}
      </fieldset>

      <label className="field">
        <span>תקציב</span>
        <input name="budget" defaultValue={v.budget} inputMode="decimal" placeholder="₪" autoComplete="off" aria-invalid={!!e.budget} />
        {e.budget && <small className="field-error" role="alert">{e.budget}</small>}
      </label>

      {id && (
        <fieldset className="field">
          <legend>תאריכי שלבים</legend>
          {statuses.map((s, i) => (
            <label key={s} className="field" style={reached >= 0 && i > reached ? { display: "none" } : undefined}>
              <span>{s}</span>
              <input
                name={`date${i}`}
                defaultValue={v[`date${i}`] ?? ""}
                inputMode="decimal"
                placeholder={ERRORS.datePlaceholder}
                autoComplete="off"
                aria-label={`תאריך: ${s}`}
                aria-invalid={!!e[`date${i}`]}
              />
              {e[`date${i}`] && <small className="field-error" role="alert">{e[`date${i}`]}</small>}
            </label>
          ))}
        </fieldset>
      )}

      <label className="field">
        <span>הערה</span>
        <textarea name="note" defaultValue={v.note} rows={3} maxLength={MAX_NOTE_LENGTH} onInput={(ev) => setNoteFull(ev.currentTarget.value.length >= MAX_NOTE_LENGTH)} aria-invalid={!!e.note} />
        {noteFull && !e.note && <small className="field-hint" role="status">הגעתם למקסימום: {MAX_NOTE_LENGTH} תווים</small>}
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      {id ? (
        // Editing inline: close the section and undo typed changes; stay on the project.
        <button
          type="button"
          className="text-button"
          onClick={(ev) => {
            ev.currentTarget.form?.reset();
            ev.currentTarget.closest("details")?.removeAttribute("open");
          }}
        >
          ביטול
        </button>
      ) : (
        <BackLink href={cancelHref} label="ביטול" className="text-button" />
      )}
    </form>
  );
}
