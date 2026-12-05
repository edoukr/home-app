"use client";

import { useEffect, useState } from "react";
import { restoreProjectAction } from "./actions";

const UNDO_SECONDS = 10;

/** On /projects after a project was deleted: "הפרויקט <name> נמחק · ביטול". Mount with a new `key` per delete. */
export function DeletedToast({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    // Shown once: a reload must not show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("deleted");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    const timer = setTimeout(() => setOpen(false), UNDO_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="deleted-toast">
      <span>הפרויקט {name} נמחק</span>
      <form action={restoreProjectAction}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="toast-btn">ביטול</button>
      </form>
    </div>
  );
}
