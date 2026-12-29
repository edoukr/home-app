"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { markRoomChanged } from "@/lib/stale-room";
import { scrollAboveToast } from "@/lib/toast-clear";
import { doneAction, skipAction, undoAction, undoTodayAction, unskipAction, type DoneState } from "./actions";

type Toast = { id: string; name: string; state: NonNullable<DoneState> | "skip" };

function toastText(t: Toast): string {
  if (t.state === "skip") return `${t.name}: לא היום`;
  return t.state.already ? `${t.name}: כבר סומן היום` : `${t.name} ✓`;
}

/**
 * Tap = done. Shows "<name> ✓" with "בטל" until tapped, closed or replaced. Tap a checked chore = untick.
 * "לא היום" hides the card for today with the same kind of toast.
 * `overrides` lets a card look done (or not) right away, before the server answers.
 */
export function useDone(cardsKey = "") {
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

  function done(id: string, name: string, card = false) {
    if (saving.current.has(id)) return;
    saving.current.add(id);
    setOverrides((o) => ({ ...o, [id]: true }));
    startTransition(async () => {
      try {
        const state = await doneAction(id, card);
        markRoomChanged("service");
        if (state) show({ id, name, state });
      } finally {
        saving.current.delete(id);
      }
    });
  }

  function skip(id: string, name: string) {
    setHidden((h) => ({ ...h, [id]: true }));
    startTransition(async () => {
      const skipped = await skipAction(id);
      markRoomChanged("service");
      if (skipped) show({ id, name, state: "skip" });
      else setHidden((h) => ({ ...h, [id]: false }));
    });
  }

  function undo() {
    if (!toast) return;
    const { id, state } = toast;
    setToast(null);
    if (state === "skip") {
      setHidden((h) => ({ ...h, [id]: false }));
      startTransition(async () => {
        await unskipAction(id);
        markRoomChanged("service");
      });
      return;
    }
    setOverrides((o) => ({ ...o, [id]: false }));
    startTransition(async () => {
      await undoAction(id, state.logId, state.previous);
      markRoomChanged("service");
    });
  }

  function undone(id: string) {
    if (saving.current.has(id)) return;
    if (toast?.id === id && toast.state !== "skip") {
      // An "already done" toast carries someone else's log: undo() would be refused by the
      // server, so untick today's log like a tap without a toast does.
      if (!toast.state.already) {
        undo();
        return;
      }
      setToast(null);
    }
    setOverrides((o) => ({ ...o, [id]: false }));
    startTransition(async () => {
      await undoTodayAction(id);
      markRoomChanged("service");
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
        {!(toast.state !== "skip" && toast.state.already) && (
          <button type="button" className="toast-btn" onClick={undo}>בטל</button>
        )}
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setToast(null)}>✕</button>
      </div>
    </>
  );

  return { overrides, hidden, done, skip, undone, reset, toastView };
}
