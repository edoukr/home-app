"use client";

import { useEffect, useState } from "react";
import { FirstTaskLink } from "./first-task-link";
import { undoStageAction } from "./actions";

const SECONDS = 10;

/**
 * The normal toast after adding a project or moving it to its next stage.
 * `undo` (an encoded stage state) adds a "ביטול" button; `firstTask` adds the "add first task" link.
 * Mount with a new `key` per event. Shown once: the URL params are dropped.
 */
export function ProjectToast({
  projectId,
  message,
  undo = "",
  firstTask = false,
}: {
  projectId: string;
  message: string;
  undo?: string;
  firstTask?: boolean;
}) {
  const [open, setOpen] = useState(true);
  const withUndo = undo !== "";

  useEffect(() => {
    window.scrollTo(0, 0);
    const url = new URL(window.location.href);
    for (const key of ["added", "moved", "undo"]) url.searchParams.delete(key);
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    // A toast with undo stays until tapped or closed (WCAG 2.2.1), like the rest of the room.
    if (withUndo) return;
    const timer = setTimeout(() => setOpen(false), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [withUndo]);

  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="project-toast">
      <span className={firstTask ? "toast-nowrap" : undefined}>{message}</span>
      {firstTask && <FirstTaskLink />}
      {undo !== "" && (
        <form action={undoStageAction}>
          <input type="hidden" name="id" value={projectId} />
          <input type="hidden" name="undo" value={undo} />
          <button type="submit" className="toast-btn">ביטול</button>
        </form>
      )}
      <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setOpen(false)}>✕</button>
    </div>
  );
}
