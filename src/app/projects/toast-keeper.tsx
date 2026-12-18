"use client";

import { useState, type ReactNode } from "react";

/**
 * Keeps a one-time toast on screen after its URL params are dropped.
 * The page passes the toast (or nothing) and a `toastKey` for the event. A toast is remembered
 * from the first render that has one, so cleaning the URL (router.replace) does not remove it.
 * A different `toastKey` replaces it. An empty `toastKey` means "no new event": keep what is shown.
 */
export function ToastKeeper({ toastKey, dropKey = "", children }: { toastKey: string; dropKey?: string; children?: ReactNode }) {
  const [kept, setKept] = useState<{ key: string; node: ReactNode }>({ key: toastKey, node: children });
  if (toastKey !== "" && toastKey !== kept.key) setKept({ key: toastKey, node: children });
  // `dropKey`: a kept toast with this key no longer applies (e.g. "added" once the first task exists).
  return <>{kept.key === dropKey ? null : kept.node}</>;
}
