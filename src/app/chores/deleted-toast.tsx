"use client";

import { useEffect, useState } from "react";
import { restoreChoreAction } from "./actions";

/** On /chores/all after a chore was deleted: "<name> נמחקה · בטל". Stays until tapped or closed. Mount with a new `key` per delete. */
export function DeletedChoreToast({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    // Shown once: a reload must not show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("deleted");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
  }, []);
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="deleted-toast">
      <span>{name} נמחקה</span>
      <form action={restoreChoreAction}>
        <input type="hidden" name="id" value={id} />
        <button type="submit" className="toast-btn">בטל</button>
      </form>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setOpen(false)}>✕</button>
    </div>
  );
}
