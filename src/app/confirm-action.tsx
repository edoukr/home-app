"use client";

import { useState } from "react";

/** A costly action asks first: one tap shows the question, the second tap does it. */
export function ConfirmAction({
  action,
  label,
  question,
  confirmLabel,
  cancelLabel = "ביטול",
}: {
  action: (formData: FormData) => void | Promise<void>;
  label: string;
  question: string;
  confirmLabel: string;
  cancelLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className="button button-quiet" onClick={() => setAsking(true)}>{label}</button>
    );
  }
  return (
    <form action={action} className="confirm" role="alertdialog" aria-label={`אישור: ${label}`}>
      <strong>{question}</strong>
      <button type="submit" className="button button-danger">{confirmLabel}</button>
      <button type="button" className="text-button" onClick={() => setAsking(false)}>{cancelLabel}</button>
    </form>
  );
}
