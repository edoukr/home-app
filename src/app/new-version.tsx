"use client";

import { useEffect, useState } from "react";
import { justUpdated, RELOADED_KEY, shouldReload, UPDATED_TEXT } from "@/lib/new-version";

/** Reload the page for a new version, if this error is one. True when it reloads. */
export function reloadIfNewVersion(error: unknown): boolean {
  if (!shouldReload(error, sessionStorage.getItem(RELOADED_KEY), Date.now())) return false;
  sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  window.location.reload();
  return true;
}

/**
 * On every page: a tap that failed because the app was updated meanwhile reloads the page,
 * and after that reload a short note says so.
 */
export function NewVersion() {
  const [updated, setUpdated] = useState(false);
  useEffect(() => {
    if (justUpdated(sessionStorage.getItem(RELOADED_KEY), Date.now())) {
      sessionStorage.removeItem(RELOADED_KEY);
      // After hydration (the server never knows), and gone after a few seconds.
      const show = setTimeout(() => setUpdated(true), 0);
      const hide = setTimeout(() => setUpdated(false), 4000);
      return () => {
        clearTimeout(show);
        clearTimeout(hide);
      };
    }
  }, []);
  useEffect(() => {
    const onRejection = (e: PromiseRejectionEvent) => {
      if (reloadIfNewVersion(e.reason)) e.preventDefault();
    };
    window.addEventListener("unhandledrejection", onRejection);
    return () => window.removeEventListener("unhandledrejection", onRejection);
  }, []);
  return updated ? (
    <div className="toast" role="status" data-testid="new-version">
      <span>{UPDATED_TEXT}</span>
    </div>
  ) : null;
}
