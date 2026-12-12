"use client";

import { useEffect, useState } from "react";
import { droppedDatesText } from "@/lib/projects";
import { undoStageAction } from "./actions";

const SECONDS = 4;

/**
 * After an edit is saved: close the edit section, go to the top and say "נשמר". Mount with a new `key` per save.
 * `dropped` and `undo` are set when a move back to an earlier stage dropped dates: the toast says so and can undo it.
 */
export function SavedToast({ projectId, dropped = [], undo = "" }: { projectId: string; dropped?: readonly string[]; undo?: string }) {
  const [open, setOpen] = useState(true);
  const withUndo = dropped.length > 0 && undo !== "";

  useEffect(() => {
    document.querySelector("details.proj-edit")?.removeAttribute("open");
    window.scrollTo(0, 0);
    // Shown once: a reload must not show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    url.searchParams.delete("undo");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    // A toast with undo stays until tapped or closed (WCAG 2.2.1).
    if (withUndo) return;
    const timer = setTimeout(() => setOpen(false), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [withUndo]);

  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="saved-toast">
      <span>{withUndo ? droppedDatesText(dropped) : "נשמר"}</span>
      {withUndo && (
        <form action={undoStageAction}>
          <input type="hidden" name="id" value={projectId} />
          <input type="hidden" name="undo" value={undo} />
          <button type="submit" className="toast-btn">ביטול</button>
        </form>
      )}
      {withUndo && (
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setOpen(false)}>✕</button>
      )}
    </div>
  );
}
