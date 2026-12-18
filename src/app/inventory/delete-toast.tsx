"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { DELETE_UNDO_SECONDS } from "@/lib/inventory";
import { undoBoughtAction, undoDeleteAction } from "./actions";

/** Query values the list reads the toast from: delete ("undo", "gone") and "עדכון המלאי" ("bought", "done"). */
const KINDS = {
  delete: { id: "undo", text: "gone", undo: undoDeleteAction, testId: "delete-toast" },
  saved: { id: "saved", text: "said", undo: null, testId: "saved-toast" },
  bought: { id: "bought", text: "done", undo: undoBoughtAction, testId: "bought-toast" },
} as const;

/** "נמחק: חלב" or "3 פריטים עודכנו במלאי" with "ביטול" for a few seconds. Same dark toast as after shopping. */
export function DeleteToast({ undoId, text, kind = "delete" }: { undoId: string; text: string; kind?: keyof typeof KINDS }) {
  const k = KINDS[kind];
  const [open, setOpen] = useState(true);
  /** What the undo skipped ("כבר במלאי: חלב"), shown after the toast closed. */
  const [note, setNote] = useState("");
  const [, startTransition] = useTransition();
  const router = useRouter();
  const path = usePathname();
  const used = useRef(false);
  const close = () => {
    if (used.current) return;
    setOpen(false);
    dropQuery();
  };
  const dropQuery = () => {
    // Drop the query values so a reload does not bring the toast back.
    const query = new URLSearchParams(window.location.search);
    query.delete(k.id);
    query.delete(k.text);
    const rest = query.toString();
    router.replace(rest ? `${path}?${rest}` : path, { scroll: false });
  };
  useEffect(() => {
    // After a save the list jumps to the saved row, so nobody scrolls to check.
    if (kind === "saved") document.getElementById(`item-${undoId}`)?.scrollIntoView({ block: "center" });
    const t = setTimeout(close, DELETE_UNDO_SECONDS * 1000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [undoId]);
  if (note) {
    return (
      <div className="toast" role="status" data-testid="undo-note">
        <span>{note}</span>
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => {
            setNote("");
            dropQuery();
          }}>✕</button>
      </div>
    );
  }
  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid={k.testId}>
      <span>{text}</span>
      {k.undo && (
      <button
        type="button"
        className="toast-btn"
        onClick={() => {
          used.current = true;
          setOpen(false);
          startTransition(async () => {
            const said = await k.undo(undoId);
            if (said) {
              setNote(said);
              // The query values go after the note, or the page would drop this toast with it.
              setTimeout(() => {
                setNote("");
                dropQuery();
              }, DELETE_UNDO_SECONDS * 1000);
            } else dropQuery();
          });
        }}
      >
        ביטול
      </button>
      )}
      <button type="button" className="toast-close" aria-label="סגירה" onClick={close}>✕</button>
    </div>
  );
}
