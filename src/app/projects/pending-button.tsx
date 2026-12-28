"use client";

import { useFormStatus } from "react-dom";

/** A submit button that is disabled while its form is sending, so a double tap sends once. */
export function PendingButton({ className, testId, children }: { className: string; testId?: string; children: React.ReactNode }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" className={className} data-testid={testId} disabled={pending}>
      {children}
    </button>
  );
}
