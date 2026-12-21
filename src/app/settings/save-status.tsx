"use client";

import { useEffect, type RefObject } from "react";
import { firstErrorField, saveLabel } from "@/lib/save-status";

/** One status line for every save in ניהול. With a testId it stays in the page (empty) between saves. */
export function SaveStatus({ pending, saved, testId }: { pending: boolean; saved: boolean; testId?: string }) {
  const label = saveLabel({ pending, saved });
  if (!label && !testId) return null;
  return (
    <p className="copy-status" role="status" data-testid={testId}>
      {label}
    </p>
  );
}

/** After a failed submit, move focus to the first field with an error. */
export function useFocusOnError(form: RefObject<HTMLElement | null>, errors: Record<string, string | undefined>, order: readonly string[], answer?: unknown) {
  const name = firstErrorField(errors, order);
  const key = name ? `${name}:${errors[name]}` : "";
  useEffect(() => {
    if (!name) return;
    form.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, answer]);
}
