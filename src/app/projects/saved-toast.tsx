"use client";

import { useEffect, useState } from "react";

const SECONDS = 4;

/** After an edit is saved: close the edit section, go to the top and say "נשמר". Mount with a new `key` per save. */
export function SavedToast() {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    document.querySelector("details.proj-edit")?.removeAttribute("open");
    window.scrollTo(0, 0);
    // Shown once: a reload must not show it again.
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    window.history.replaceState(window.history.state, "", url.pathname + url.search);
    const timer = setTimeout(() => setOpen(false), SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);

  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="saved-toast">
      <span>נשמר</span>
    </div>
  );
}
