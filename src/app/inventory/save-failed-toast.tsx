"use client";

import { useCallback, useState, type ReactNode } from "react";
import { saveFailedText } from "@/lib/save-failed";

/** For a tap that got no answer (no signal): the toast to render, and `fail(name, retry)` to show it with "שוב". */
export function useSaveFailed(): [ReactNode, (name: string, retry: () => void) => void] {
  const [failed, setFailed] = useState<{ name: string; retry: () => void } | null>(null);
  const fail = useCallback((name: string, retry: () => void) => setFailed({ name, retry }), []);
  const node = failed ? (
    <div className="toast" role="alert" data-testid="save-failed">
      <span>{saveFailedText(failed.name)}</span>
      <button
        type="button"
        className="toast-btn"
        onClick={() => {
          const { retry } = failed;
          setFailed(null);
          retry();
        }}
      >
        שוב
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setFailed(null)}>✕</button>
    </div>
  ) : null;
  return [node, fail];
}
