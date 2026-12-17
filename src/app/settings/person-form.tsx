"use client";

import { useActionState, useRef } from "react";
import { SaveStatus, useFocusOnError } from "./save-status";
import { DISPLAY_NAME_MAX } from "@/lib/users";
import { saveDisplayNameAction, type NameFormState } from "./actions";

export function PersonForm({ email, name }: { email: string; name: string }) {
  const [state, action, pending] = useActionState<NameFormState, FormData>(saveDisplayNameAction, {});
  const form = useRef<HTMLFormElement>(null);
  useFocusOnError(form, { displayName: state.error }, ["displayName"]);
  return (
    <form ref={form} action={action} className="expense-form" key={name}>
      <input type="hidden" name="email" value={email} />
      <label className="field">
        <span>שם באפליקציה</span>
        <input name="displayName" autoComplete="off" maxLength={DISPLAY_NAME_MAX} defaultValue={state.value ?? name} aria-invalid={!!state.error} />
        {state.error && <small className="field-error" role="alert">{state.error}</small>}
      </label>
      <button type="submit" className="button button-quiet" disabled={pending}>שמירת שם</button>
      <SaveStatus pending={pending} saved={!!state.saved} />
    </form>
  );
}
