"use client";

import { useEffect, useState } from "react";
import { restoredText, savedText } from "@/lib/nav";
import type { Saved } from "./saved";

/**
 * After a chore save: scroll to its row (when the list has it), mark the row for a moment, and show
 * the dark toast "<name> נשמרה". Then `saved` leaves the address so a refresh does not repeat it.
 */
export function SavedNotice({ saved }: { saved: Saved }) {
  const [shown, setShown] = useState(saved);
  const id = saved?.id;
  useEffect(() => {
    if (!id) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("saved");
    url.searchParams.delete("restored");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const row = document.querySelector<HTMLElement>(`[data-chore-id="${CSS.escape(id)}"]`);
    row?.scrollIntoView({ block: "center" });
    row?.setAttribute("data-saved", "true");
    const mark = setTimeout(() => row?.removeAttribute("data-saved"), 2500);
    const close = setTimeout(() => setShown(null), 5000);
    return () => {
      clearTimeout(mark);
      clearTimeout(close);
    };
  }, [id]);
  if (!shown) return null;
  return (
    <>
      <div className="toast-spacer" aria-hidden="true" />
      <div className="toast" role="status">
        <span>{shown.restored ? restoredText(`יום ${shown.name}`) : savedText(shown.name)}</span>
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setShown(null)}>✕</button>
      </div>
    </>
  );
}
