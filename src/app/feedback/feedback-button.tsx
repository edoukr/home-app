"use client";

import { useActionState, useState } from "react";
import { usePathname } from "next/navigation";
import { sendFeedbackAction, type FeedbackState } from "./actions";

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const [state, action, pending] = useActionState<FeedbackState, FormData>(sendFeedbackAction, {});

  if (!open) {
    return (
      <button type="button" className="text-button" onClick={() => setOpen(true)}>
        משוב
      </button>
    );
  }
  return (
    <div className="shop-sheet feedback-sheet" role="dialog" aria-label="משוב">
      {state.sent ? (
        <>
          <p role="status" data-testid="feedback-sent">תודה! קיבלנו.</p>
          <button type="button" className="button button-quiet" onClick={() => window.location.reload()}>
            סגירה
          </button>
        </>
      ) : (
        <form action={action} className="expense-form">
          <input type="hidden" name="path" value={path} />
          <label className="field">
            <span>מה תרצו לספר לנו?</span>
            <textarea name="text" rows={4} maxLength={2000} required defaultValue={state.text} aria-invalid={state.error ? true : undefined} />
          </label>
          {state.error && <p className="field-error" role="alert">{state.error}</p>}
          <div className="home-actions">
            <button type="submit" className="button" disabled={pending}>שליחה</button>
            <button type="button" className="button button-quiet" onClick={() => setOpen(false)}>ביטול</button>
          </div>
        </form>
      )}
    </div>
  );
}
