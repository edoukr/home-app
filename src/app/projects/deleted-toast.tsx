"use client";

import { useState } from "react";
import { restoreProjectAction } from "./actions";
import { useCleanUrl } from "./use-clean-url";

/** On /projects after a project was deleted: "הפרויקט <name> נמחק · ביטול". Stays until tapped or closed. Mount with a new `key` per delete. */
export function DeletedToast({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(true);
  // Shown once: a reload must not show it again.
  useCleanUrl(["deleted"]);
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="deleted-toast">
      <span>הפרויקט {name} נמחק</span>
      <form action={restoreProjectAction}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="toast-btn">ביטול</button>
      </form>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setOpen(false)}>✕</button>
    </div>
  );
}
