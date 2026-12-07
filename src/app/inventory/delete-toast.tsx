"use client";

import { useEffect, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DELETE_UNDO_SECONDS } from "@/lib/inventory";
import { undoDeleteAction } from "./actions";

/** "נמחק: חלב" with "ביטול" for a few seconds. Same dark toast as after shopping. */
export function DeleteToast({ undoId, text }: { undoId: string; text: string }) {
  const [open, setOpen] = useState(true);
  const [, startTransition] = useTransition();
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
  };
  useEffect(() => {
    const t = setTimeout(close, DELETE_UNDO_SECONDS * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoId]);
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="delete-toast">
      <span>{text}</span>
      <button
        type="button"
        className="toast-btn"
        onClick={() => {
          close();
          startTransition(async () => {
            await undoDeleteAction(undoId);
          });
        }}
      >
        ביטול
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={close}>✕</button>
    </div>
  );
}
