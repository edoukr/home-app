"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { undoDeleteMealAction } from "./actions";

/** The dark toast with "ביטול", as in the pantry. It closes by itself after `seconds`. */
export function UndoToast({
  text,
  seconds,
  testId,
  onUndo,
  onClose,
}: {
  text: string;
  seconds: number;
  testId: string;
  onUndo: () => Promise<void>;
  onClose: () => void;
}) {
  const [, startTransition] = useTransition();
  const used = useRef(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const t = setTimeout(() => close.current(), seconds * 1000);
    return () => clearTimeout(t);
  }, [text, seconds]);
  return (
    <div className="toast" role="status" data-testid={testId}>
      <span>{text}</span>
      <button
        type="button"
        className="toast-btn"
        onClick={() => {
          if (used.current) return;
          used.current = true;
          startTransition(async () => {
            await onUndo();
            onClose();
          });
        }}
      >
        ביטול
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={onClose}>✕</button>
    </div>
  );
}

/** "נמחקה: ארוחת שישי" on the meals list, from the query values the delete left. */
export function DeletedMealToast({ undoId, text, seconds }: { undoId: string; text: string; seconds: number }) {
  const [open, setOpen] = useState(true);
  const router = useRouter();
  const path = usePathname();
  const close = () => {
    setOpen(false);
    // Drop the query values so a reload does not bring the toast back.
    const query = new URLSearchParams(window.location.search);
    query.delete("undo");
    query.delete("gone");
    const rest = query.toString();
    router.replace(rest ? `${path}?${rest}` : path, { scroll: false });
    // The list without the query may come from the client cache, from before the delete.
    router.refresh();
  };
  if (!open) return null;
  return (
    <UndoToast
      key={undoId}
      text={text}
      seconds={seconds}
      testId="meal-delete-toast"
      onUndo={() => undoDeleteMealAction(undoId)}
      onClose={close}
    />
  );
}
