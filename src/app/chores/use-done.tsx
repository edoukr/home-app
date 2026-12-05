"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { UNDO_SECONDS } from "@/lib/chores";
import { doneAction, undoAction, undoTodayAction, type DoneState } from "./actions";

type Toast = { id: string; name: string; state: NonNullable<DoneState> };

/**
 * Tap = done. Shows "<name> ✓" with "בטל" for a few seconds. Tap a checked chore = untick.
 * `overrides` lets a card look done (or not) right away, before the server answers.
 */
export function useDone() {
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [, startTransition] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function done(id: string, name: string) {
    setOverrides((o) => ({ ...o, [id]: true }));
    startTransition(async () => {
      const state = await doneAction(id);
      if (!state) return;
      setToast({ id, name, state });
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setToast(null), UNDO_SECONDS * 1000);
    });
  }

  function undo() {
    if (!toast) return;
    const { id, state } = toast;
    clearTimeout(timer.current);
    setToast(null);
    setOverrides((o) => ({ ...o, [id]: false }));
    startTransition(async () => {
      await undoAction(id, state.logId, state.previous);
    });
  }

  function undone(id: string) {
    if (toast?.id === id) {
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
    <div className="toast" role="status">
      <span>{toast.name} ✓</span>
      <button type="button" className="toast-btn" onClick={undo}>בטל</button>
    </div>
  );

  return { overrides, done, undone, reset, toastView };
}
