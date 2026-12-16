"use client";

import { useRef, useState, useTransition } from "react";
import { DISPLAY_NAME_MAX } from "@/lib/users";
import { saveDisplayNameAction } from "./actions";

/** One person's name. Saves on Enter or when leaving the field. Empty goes back to the Google name. */
export function PersonForm({ email, name, label }: { email: string; name: string; label: string }) {
  const [value, setValue] = useState(name);
  const [error, setError] = useState<string>();
  const [saved, setSaved] = useState(false);
  const last = useRef(name);
  const [, start] = useTransition();

  function commit() {
    const typed = value.trim();
    if (typed === last.current) return;
    const before = last.current;
    last.current = typed;
    setSaved(false);
    start(async () => {
      const data = new FormData();
      data.set("email", email);
      data.set("displayName", typed);
      const r = await saveDisplayNameAction({}, data);
      if (r.error) {
        last.current = before;
        setError(r.error);
        return;
      }
      last.current = r.value ?? typed;
      setValue(last.current);
      setError(undefined);
      setSaved(true);
    });
  }

  return (
    <div className="field">
      <label htmlFor={`name-${email}`}>{label}</label>
      <input
        id={`name-${email}`}
        autoComplete="off"
        maxLength={DISPLAY_NAME_MAX}
        value={value}
        aria-invalid={!!error}
        onChange={(e) => { setValue(e.target.value); setSaved(false); }}
        onBlur={commit}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); commit(); } }}
      />
      <small className="field-hint" dir="ltr">{email}</small>
      {error && <small className="field-error" role="alert">{error}</small>}
      {saved && <p className="copy-status" role="status">נשמר</p>}
    </div>
  );
}
