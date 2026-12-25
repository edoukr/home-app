"use client";

import { useEffect } from "react";

/**
 * A status note that comes from the URL (?gmail=connected). It shows once:
 * the URL is cleaned right after, so reload and back show the page without it.
 */
export function OneTimeNote({ text, cleanPath, className = "home-note" }: { text?: string; cleanPath: string; className?: string }) {
  useEffect(() => {
    window.history.replaceState(window.history.state, "", cleanPath);
  }, [cleanPath]);
  if (!text) return null;
  return <p className={className} role="status">{text}</p>;
}
