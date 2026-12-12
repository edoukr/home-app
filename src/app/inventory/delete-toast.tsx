"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DELETE_UNDO_SECONDS } from "@/lib/inventory";
import { undoBoughtAction, undoDeleteAction } from "./actions";

/** Query values the list reads the toast from: delete ("undo", "gone") and "עדכון המלאי" ("bought", "done"). */
const KINDS = {
  delete: { id: "undo", text: "gone", undo: undoDeleteAction, testId: "delete-toast" },
  bought: { id: "bought", text: "done", undo: undoBoughtAction, testId: "bought-toast" },
} as const;

/** "נמחק: חלב" or "3 פריטים עודכנו במלאי" with "ביטול" for a few seconds. Same dark toast as after shopping. */
export function DeleteToast({ undoId, text, kind = "delete" }: { undoId: string; text: string; kind?: keyof typeof KINDS }) {
  const k = KINDS[kind];
  const [open, setOpen] = useState(true);
  const [, startTransition] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const close = () => {
    setOpen(false);
    // Drop the query values so a reload does not bring the toast back.
    const query = new URLSearchParams(window.location.search);
    query.delete(k.id);
    query.delete(k.text);
    const rest = query.toString();
    router.replace(rest ? `${path}?${rest}` : path, { scroll: false });
  };
  useEffect(() => {
    const t = setTimeout(close, DELETE_UNDO_SECONDS * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoId]);
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid={k.testId}>
      <span>{text}</span>
      <button
        type="button"
        className="toast-btn"
        onClick={() => {
          close();
          startTransition(async () => {
            await k.undo(undoId);
          });
        }}
      >
        ביטול
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={close}>✕</button>
    </div>
  );
}
