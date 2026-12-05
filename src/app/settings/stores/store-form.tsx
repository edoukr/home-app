"use client";

import { BackLink } from "@/app/back-link";
import { useActionState, useEffect, useRef } from "react";
import { saveStore, type StoreFormState } from "./actions";
import type { StoreInput } from "@/lib/stores";

export function StoreForm({
  kinds,
  categories,
  owners,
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
  initial: Required<StoreInput>;
  id?: string;
}) {
  const [state, action, pending] = useActionState<StoreFormState, FormData>(saveStore, {});
  const v = { ...initial, ...state.input };
  const e = state.errors ?? {};
  const formRef = useRef<HTMLFormElement>(null);

  // After a failed save the form is long and the errors are above the button: go to the first one.
  useEffect(() => {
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
        <p className="field-error" role="alert">
          {state.message}{" "}
          <button type="button" className="text-button" onClick={() => window.location.reload()}>טעינה מחדש</button>
        </p>
      )}
      {from && <input type="hidden" name="from" value={from} />}

      <label className="field">
        <span>שם</span>
        <input name="name" defaultValue={v.name} autoComplete="off" autoFocus={!id} required maxLength={60} aria-invalid={!!e.name} />
        {e.name && <small className="field-error" role="alert">{e.name}</small>}
      </label>

      <label className="field">
        <span>שולחי חשבוניות במייל (לא חובה)</span>
        <textarea name="senders" defaultValue={v.senders} rows={3} dir="ltr" autoComplete="off" aria-invalid={!!e.senders} />
        <small className="field-hint">כתובת מייל או @דומיין, מופרדים בפסיק או בשורה חדשה. אפשר עד 10 שולחים.</small>
        {e.senders && <small className="field-error" role="alert">{e.senders}</small>}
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

      <label className="field">
        <span>אתר (לא חובה)</span>
        <input name="website" defaultValue={v.website} dir="ltr" inputMode="url" autoComplete="off" maxLength={200} aria-invalid={!!e.website} />
        {e.website && <small className="field-error" role="alert">{e.website}</small>}
      </label>

      <fieldset className="field">
        <legend>ברירת מחדל לקטגוריות</legend>
        <div className="chips">
          {categories.map((c) => (
            <label key={c} className="chip">
              <input type="checkbox" name="categories" value={c} defaultChecked={(v.categories ?? []).includes(c)} />
              <span>{c}</span>
            </label>
          ))}
        </div>
        <small className="field-hint">קטגוריה יכולה להיות ברירת מחדל של מקום אחד. אם תבחרו קטגוריה שכבר שייכת למקום אחר, היא תעבור לכאן.</small>
        {Object.keys(owners).length > 0 && (
          <small className="field-hint">כרגע: {Object.entries(owners).map(([c, n]) => `${c}: ${n}`).join(" · ")}</small>
        )}
        {e.categories && <small className="field-error" role="alert">{e.categories}</small>}
      </fieldset>

      <fieldset className="field">
        <legend>פרויקטים</legend>
        <div className="chips">
          <label className="chip">
            <input type="checkbox" name="isProjectDefault" value="yes" defaultChecked={!!v.isProjectDefault} />
            <span>ברירת מחדל לקניות של פרויקטים</span>
          </label>
        </div>
      </fieldset>

      <label className="field">
        <span>הערה (לא חובה)</span>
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
