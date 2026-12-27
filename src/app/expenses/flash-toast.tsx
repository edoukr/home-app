"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FLASH_COOKIE, FLASH_SECONDS, type Flash } from "@/lib/expense-flash";
import { undoDeleteAction } from "./actions";
import { addAnywayAction, undoIgnoreAction, undoIgnoreAllAction } from "./inbox/actions";

/** The dark toast after save, delete, ignore or approve. Gone after 10 seconds, unless it has undo: then it stays until tapped or closed. Mount it with a new `key` per message. */
export function FlashToast({ flash }: { flash: Flash }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  const { undo, unignore, unignoreAll, addAnyway } = flash;
  const canUndo = Boolean(undo || unignore || unignoreAll);
  const hasButton = canUndo || Boolean(addAnyway);

  useEffect(() => {
    // Shown once: a reload must not show it again.
    document.cookie = `${FLASH_COOKIE}=; path=/expenses; max-age=0`;
    // A toast with undo stays until tapped, closed or the page is left (WCAG 2.2.1).
    if (hasButton) return;
    const timer = setTimeout(() => setOpen(false), FLASH_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [hasButton]);

  if (!open) return null;
  return (
    <div className="toast" role="status" data-testid="flash-toast">
      {flash.href ? (
        <Link href={flash.href} className="toast-link" onClick={() => setOpen(false)}>{flash.text}</Link>
      ) : (
        <span>{flash.text}</span>
      )}
      {canUndo && (
        <button
          type="button"
          className="toast-btn"
          onClick={async () => {
            setOpen(false);
            if (undo) await undoDeleteAction(undo);
            else if (unignore) await undoIgnoreAction(unignore);
            else if (unignoreAll) await undoIgnoreAllAction(unignoreAll);
            router.refresh();
          }}
        >
          ביטול
        </button>
      )}
      {addAnyway && (
        <button
          type="button"
          className="toast-btn"
          onClick={async () => {
            setOpen(false);
            await addAnywayAction(addAnyway);
            router.refresh();
          }}
        >
          להוסיף בכל זאת
        </button>
      )}
      {hasButton && (
        <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setOpen(false)}>✕</button>
      )}
    </div>
  );
}
