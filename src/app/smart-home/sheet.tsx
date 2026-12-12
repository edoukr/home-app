"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

/**
 * A bottom sheet: handle, title, ✕, scrolls, at most ~82% of the screen.
 * A native modal dialog: focus stays inside, Esc closes; a tap outside closes too.
 * (The shared sheet of #838 is not merged yet; swap this for it when it is.)
 */
export function Sheet({
  title,
  action,
  onClose,
  children,
  testId,
}: {
  title: string;
  /** Shown next to the title (for example the room switch). */
  action?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  testId?: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-labelledby={titleId}
      data-testid={testId}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sheet-body">
        <span className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          {action}
          <button type="button" className="sheet-close" aria-label="סגירה" onClick={onClose}>
            ✕
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
