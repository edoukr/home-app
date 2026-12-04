"use client";

import Link from "next/link";
import { useActionState } from "react";
import { saveProject, type ProjectFormState } from "./actions";

export type ProjectValues = { name: string; status: string; note: string };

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

  return (
    <form action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}

      <label className="field">
        <span>שם הפרויקט</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={80} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <fieldset className="field">
        <legend>סטטוס</legend>
        <div className="chips">
          {statuses.map((s) => (
            <label key={s} className="chip">
              <input type="radio" name="status" value={s} defaultChecked={v.status === s} required />
              <span>{s}</span>
            </label>
          ))}
        </div>
        {e.status && <small className="field-error" role="alert">{e.status}</small>}
      </fieldset>

      <label className="field">
        <span>הערה (לא חובה)</span>
        <textarea name="note" defaultValue={v.note} rows={3} maxLength={500} aria-invalid={!!e.note} />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <Link href={cancelHref} className="text-button">ביטול</Link>
    </form>
  );
}
