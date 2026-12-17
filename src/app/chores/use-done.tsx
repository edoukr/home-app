"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { scrollAboveToast } from "@/lib/toast-clear";
import { orderToastText } from "@/lib/order-day";
import { doneAction, skipAction, undoAction, undoLogAction, undoTodayAction, unskipAction, type DoneState } from "./actions";

/** The order sheet's save: its own words, and "בטל" removes the log and its expenses. */
type OrderToast = { order: true; logId: string; text: string };
type Toast = { id: string; name: string; state: NonNullable<DoneState> | "skip" | OrderToast };

function isOrder(state: Toast["state"]): state is OrderToast {
  return typeof state === "object" && "order" in state;
}

function toastText(t: Toast): string {
  if (t.state === "skip") return `${t.name}: לא היום`;
  if (isOrder(t.state)) return t.state.text;
  return t.state.already ? `${t.name}: כבר סומן היום` : `${t.name} ✓`;
}

/**
 * Tap = done. Shows "<name> ✓" with "בטל" until tapped, closed or replaced. Tap a checked chore = untick.
 * "לא היום" hides the card for today with the same kind of toast.
 * `overrides` lets a card look done (or not) right away, before the server answers.
 */
export function useDone(cardsKey = "", onOrderUndo?: (id: string) => void) {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [, startTransition] = useTransition();
  // Cards whose first tap the server has not answered yet: a second tap on them is ignored,
  // so the card, the server and the toast never disagree.
  const saving = useRef(new Set<string>());
  // A toast must not cover the next card to tap: scroll that card above it, also when the
  // card list changes while the toast is up (`cardsKey`): the next chore fills in.
  useEffect(() => {
    if (!toast) return;
    const el = document.querySelector(".toast");
    if (!el) return;
    const toastTop = el.getBoundingClientRect().top;
    const undone = document.querySelectorAll('.chore-cards > .chore-card[data-done="false"]');
    const dy = scrollAboveToast([...undone].map((c) => c.getBoundingClientRect()), toastTop);
    if (dy > 0) window.scrollBy({ top: dy });
  }, [toast, cardsKey]);

  function show(next: Toast) {
    setToast(next);
  }

  function done(id: string, name: string) {
    if (saving.current.has(id)) return;
    saving.current.add(id);
    setOverrides((o) => ({ ...o, [id]: true }));
    startTransition(async () => {
      try {
        const state = await doneAction(id);
        if (state) show({ id, name, state });
      } finally {
        saving.current.delete(id);
      }
    });
  }

  /** The order sheet saved: the same toast as a tick, with the amount written (or just "✓"). */
  function ordered(id: string, name: string, logId: string | null, total: number) {
    if (logId) show({ id, name, state: { order: true, logId, text: orderToastText(total) } });
  }

  function skip(id: string, name: string) {
    setHidden((h) => ({ ...h, [id]: true }));
    startTransition(async () => {
      if (await skipAction(id)) show({ id, name, state: "skip" });
      else setHidden((h) => ({ ...h, [id]: false }));
    });
  }

  function undo() {
    if (!toast) return;
    const { id, state } = toast;
    setToast(null);
    if (isOrder(state)) {
      setOverrides((o) => ({ ...o, [id]: false }));
      onOrderUndo?.(id);
      startTransition(async () => {
        await undoLogAction(state.logId);
      });
      return;
    }
    if (state === "skip") {
      setHidden((h) => ({ ...h, [id]: false }));
      startTransition(async () => {
        await unskipAction(id);
      });
      return;
    }
    setOverrides((o) => ({ ...o, [id]: false }));
    startTransition(async () => {
      await undoAction(id, state.logId, state.previous);
    });
  }

  function undone(id: string) {
    if (saving.current.has(id)) return;
    if (toast?.id === id && toast.state !== "skip") {
      undo();
      return;
    }
    setOverrides((o) => ({ ...o, [id]: false }));
    startTransition(async () => {
      await undoTodayAction(id);
    });
  }

  /** Forget what a card showed on its own, once the server state was changed elsewhere (the day list). */
  function reset(id: string) {
    setOverrides((o) => ({ ...o, [id]: false }));
    setToast((t) => (t?.id === id ? null : t));
  }

  const toastView = toast && (
    <>
      <div className="toast-spacer" aria-hidden="true" />
      <div className="toast" role="status">
        <span>{toastText(toast)}</span>
        {!(toast.state !== "skip" && !isOrder(toast.state) && toast.state.already) && (
          <button type="button" className="toast-btn" onClick={undo}>בטל</button>
        )}
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setToast(null)}>✕</button>
      </div>
    </>
  );

  return { overrides, hidden, done, ordered, skip, undone, reset, toastView };
}
