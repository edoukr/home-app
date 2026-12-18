"use client";

import { useEffect } from "react";

/** The one-time "נוספו N פריטים" line. Drops `?starter=` from the URL once shown, so back/reload don't repeat it. */
export function StarterNote({ text }: { text: string }) {
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    if (!query.has("starter")) return;
    query.delete("starter");
    const rest = query.toString();
    // replaceState keeps what is on screen; Next syncs its router with it.
    window.history.replaceState(window.history.state, "", rest ? `${window.location.pathname}?${rest}` : window.location.pathname);
  }, [text]);
  return <p className="field-hint" role="status" data-testid="starter-done">{text}</p>;
}
