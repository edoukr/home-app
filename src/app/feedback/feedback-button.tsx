"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { sendFeedbackAction, type FeedbackState } from "./actions";

export function FeedbackButton() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const [state, action, pending] = useActionState<FeedbackState, FormData>(sendFeedbackAction, {});

  const sheetRef = useRef<HTMLDivElement>(null);

  // Opening (and the thank-you note) must be visible above the fixed nav.
  useEffect(() => {
    if (!open) return;
    sheetRef.current?.scrollIntoView({ block: "nearest" });
    sheetRef.current?.querySelector("textarea")?.focus({ preventScroll: true });
  }, [open, state.sent]);

  if (!open) {
    return (
      <button type="button" className="text-button" onClick={() => setOpen(true)}>
        משוב
      </button>
    );
  }
  return (
    <div ref={sheetRef} className="shop-sheet feedback-sheet" role="dialog" aria-label="משוב">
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
