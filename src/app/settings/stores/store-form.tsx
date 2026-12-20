"use client";

import Link from "next/link";
import { BackLink } from "@/app/back-link";
import { useActionState, useEffect, useRef, useState } from "react";
import { useSaveExit } from "@/app/use-save-exit";
import { saveStore, type StoreFormState } from "./actions";
import { ownerNote, type StoreInput } from "@/lib/stores";

export function StoreForm({
  kinds,
  categories,
  owners,
  projectOwner,
  initial,
  id,
  version,
  from,
}: {
  /** The store's version when the form was opened, to refuse a stale save. */
  version?: string;
  from?: string | null;
  kinds: readonly string[];
  categories: readonly string[];
  /** Store name that owns each category now, for other stores. */
  owners: Record<string, string>;
  /** Name of the other store that is the project default now, if any. */
  projectOwner?: string;
  initial: Required<StoreInput>;
  id?: string;
}) {
  const [state, action, pending] = useActionState<StoreFormState, FormData>(saveStore, {});
  // React resets a form's DOM after its action; a new key remounts the checkboxes from the state.
  const [round, setRound] = useState({ state, n: 0 });
  if (round.state !== state) setRound({ state, n: round.n + 1 });
  useSaveExit(state.done);
  const v = { ...initial, ...state.input };
  const e = state.errors ?? {};
  const formRef = useRef<HTMLFormElement>(null);
  const [ticked, setTicked] = useState<readonly string[]>(v.categories ?? []);
  const [projectTicked, setProjectTicked] = useState(!!v.isProjectDefault);
  const projectNote = ownerNote(projectOwner, projectTicked);

  // After a failed save the form is long and the errors are above the button: go to the first one.
  const messageRef = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (state.message) {
      messageRef.current?.scrollIntoView({ block: "center" });
      messageRef.current?.focus();
      return;
    }
    if (!state.errors || Object.keys(state.errors).length === 0) return;
    const field = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (field) field.focus();
    else formRef.current?.querySelector(".field-error")?.scrollIntoView({ block: "center" });
  }, [state]);

  return (
    <form ref={formRef} action={action} className="expense-form">
      {id && <input type="hidden" name="id" value={id} />}
      {id && version !== undefined && <input type="hidden" name="version" value={version} />}
      {state.message && (
        <p ref={messageRef} tabIndex={-1} className="field-error" role="alert">
          {state.message}{" "}
          {state.deleted ? (
            <Link href="/settings/stores" className="text-button">חזרה לרשימה</Link>
          ) : (
            <button type="button" className="text-button" onClick={() => window.location.reload()}>טעינה מחדש</button>
          )}
        </p>
      )}
      {/* Submitted from state, not from the checkboxes: React resets the DOM after an action. */}
      {ticked.map((c) => <input key={c} type="hidden" name="categories" value={c} />)}
      {projectTicked && <input type="hidden" name="isProjectDefault" value="yes" />}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>שם</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={60} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <fieldset className="field">
        <legend>סוג</legend>
        <div className="chips">
          {kinds.map((k) => (
            <label key={k} className="chip">
              <input type="radio" name="kind" value={k} defaultChecked={v.kind === k} required />
              <span>{k}</span>
            </label>
          ))}
        </div>
        {e.kind && <small className="field-error" role="alert">{e.kind}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>ברירת מחדל לקטגוריות</legend>
        <div className="chips">
          {categories.map((c) => {
            const on = ticked.includes(c);
            const note = ownerNote(owners[c], on);
            return (
              <label key={c} className="chip">
                <input
                  type="checkbox"
                  value={c}
                  key={`${c}-${round.n}`}
                  defaultChecked={on}
                  onChange={(ev) => setTicked(ev.target.checked ? [...ticked, c] : ticked.filter((x) => x !== c))}
                />
                <span className={note ? "chip-two" : undefined}>
                  {c}
                  {note && <small data-testid={`owner-${c}`}>{note}</small>}
                </span>
              </label>
            );
          })}
        </div>
        <small className="field-hint">כל קטגוריה שייכת למקום אחד</small>
        {e.categories && <small className="field-error" role="alert">{e.categories}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>פרויקטים</legend>
        <div className="chips">
          <label className="chip">
            <input
              type="checkbox"
              key={`project-${round.n}`}
              defaultChecked={projectTicked}
              onChange={(ev) => setProjectTicked(ev.target.checked)}
            />
            <span className={projectNote ? "chip-two" : undefined}>
              ברירת מחדל לקניות של פרויקטים
              {projectNote && <small data-testid="owner-project">{projectNote}</small>}
            </span>
          </label>
        </div>
      </fieldset>

      <div className="field">
        <h2 className="section-title">מייל ואתר</h2>
        <label className="field">
          <span>שולחי חשבוניות במייל</span>
          <textarea name="senders" defaultValue={v.senders} rows={3} dir="ltr" autoComplete="off" aria-invalid={!!e.senders} />
          <small className="field-hint">כתובת מייל או @דומיין, מופרדים בפסיק או בשורה חדשה. אפשר עד 10 שולחים.</small>
          {e.senders && <small className="field-error" role="alert">{e.senders}</small>}
        </label>
        <label className="field">
          <span>אתר</span>
          <input name="website" defaultValue={v.website} dir="ltr" inputMode="url" autoComplete="off" maxLength={200} aria-invalid={!!e.website} />
          {e.website && <small className="field-error" role="alert">{e.website}</small>}
        </label>
      </div>

      <label className="field">
        <span>הערה</span>
        <textarea name="note" defaultValue={v.note} rows={3} maxLength={300} aria-invalid={!!e.note} />
        {e.note && <small className="field-error" role="alert">{e.note}</small>}
      </label>

      <button className="button" type="submit" disabled={pending}>
        {pending ? "שומר…" : "שמירה"}
      </button>
      <BackLink href="/settings/stores" from={from} label="ביטול" className="text-button" />
    </form>
  );
}
