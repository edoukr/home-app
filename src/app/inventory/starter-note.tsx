"use client";

import { useEffect } from "react";

/** The result of adding starter basics. Shown once: the query value is dropped so a reload does not bring it back. */
export function StarterNote({ text }: { text: string }) {
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    query.delete("starter");
    const rest = query.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : ""));
  }, []);
  return <p className="field-hint" role="status" data-testid="starter-done">{text}</p>;
}
