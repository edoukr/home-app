"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { nextFocus } from "@/lib/focus-trap";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The one bottom sheet: handle, title, ✕, scrolls inside, at most ~82% of the screen.
 * Focus stays inside while it is open; Esc, ✕ and a tap outside close it, and focus goes back
 * to what opened it.
 */
export function Sheet({
  title,
  onClose,
  children,
  action,
  testId = "sheet",
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  /** Shown next to the title (for example a room's switch). */
  action?: ReactNode;
  testId?: string;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const node = panel.current!;
    const items = () => [...node.querySelectorAll<HTMLElement>(FOCUSABLE)];
    // First stop: the first row, or ✕ when there are none.
    (items()[1] ?? items()[0]).focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      } else if (e.key === "Tab") {
        const list = items();
        const at = list.indexOf(document.activeElement as HTMLElement);
        const to = nextFocus(list.length, at, e.shiftKey);
        e.preventDefault();
        list[to].focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      opener?.focus();
    };
  }, []);

  return createPortal(
    <div className="sheet-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} data-testid="sheet-backdrop">
      <div ref={panel} className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} data-testid={testId}>
        <span className="sheet-handle" aria-hidden="true" />
        <div className="sheet-head">
          <h2 id={titleId}>{title}</h2>
          {action}
          <button type="button" className="sheet-close" aria-label="סגירה" onClick={onClose}>✕</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
