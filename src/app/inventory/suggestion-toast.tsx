"use client";

import { createContext, useCallback, useContext, useEffect, useState, useTransition, type ReactNode } from "react";
import { DELETE_UNDO_SECONDS } from "@/lib/inventory";
import { undoSuggestionAction } from "./actions";

type Shown = { id: string; kind: "add" | "dismiss"; text: string };
const ToastContext = createContext<(shown: Shown) => void>(() => {});

/** Lets a "אולי נגמר?" row say what it did. The toast lives here, not in the row: the row is gone once the list refreshes. */
export const useSuggestionToast = () => useContext(ToastContext);

/** "נוסף לרשימה: חומוס" / "לא נציע את חומוס השבוע" with "ביטול" for a few seconds. Same dark toast as delete. */
export function SuggestionToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<(Shown & { n: number }) | null>(null);
  const [pending, startTransition] = useTransition();
  const show = useCallback((s: Shown) => setShown((prev) => ({ ...s, n: (prev?.n ?? 0) + 1 })), []);
  const n = shown?.n;
  useEffect(() => {
    if (n === undefined) return;
    const t = setTimeout(() => setShown(null), DELETE_UNDO_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [n]);
  return (
    <ToastContext.Provider value={show}>
      {children}
      {shown && (
        <div className="toast" role="status" data-testid="suggestion-toast">
          <span>{shown.text}</span>
          <button
            type="button"
            className="toast-btn"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                try {
                  await undoSuggestionAction(shown.id, shown.kind);
                } finally {
                  setShown(null);
                }
              })
            }
          >
            ביטול
          </button>
          <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setShown(null)}>✕</button>
        </div>
      )}
    </ToastContext.Provider>
  );
}
