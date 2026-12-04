"use client";

import { useState } from "react";

/** Delete asks first: one tap shows the question, the second tap deletes. */
export function ConfirmDelete({
  action,
  fields,
  label,
  question,
  compact = false,
}: {
  action: (formData: FormData) => void | Promise<void>;
  fields: Record<string, string>;
  /** Accessible name of the first button. */
  label: string;
  question: string;
  compact?: boolean;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button
        type="button"
        className={compact ? "todo-delete" : "text-button text-button-danger"}
        aria-label={label}
        onClick={() => setAsking(true)}
      >
        {compact ? "✕" : label}
      </button>
    );
  }
  return (
    <form action={action} className={compact ? "confirm-inline" : "confirm"} role="alertdialog" aria-label="אישור מחיקה">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <strong>{question}</strong>
      <button type="submit" className="button button-danger">כן, למחוק</button>
      <button type="button" className="text-button" onClick={() => setAsking(false)}>לא, להשאיר</button>
    </form>
  );
}
