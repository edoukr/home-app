"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FLASH_COOKIE, FLASH_SECONDS, type Flash } from "@/lib/expense-flash";
import { undoDeleteAction } from "./actions";

/** The dark toast after save, delete or approve. Gone after 10 seconds. Mount it with a new `key` per message. */
export function FlashToast({ flash }: { flash: Flash }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);

  useEffect(() => {
    // Shown once: a reload must not show it again.
    document.cookie = `${FLASH_COOKIE}=; path=/expenses; max-age=0`;
    const timer = setTimeout(() => setOpen(false), FLASH_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, []);

  if (!open) return null;
  const { undo } = flash;
  return (
    <div className="toast" role="status" data-testid="flash-toast">
      {flash.href ? (
        <Link href={flash.href} className="toast-link" onClick={() => setOpen(false)}>{flash.text}</Link>
      ) : (
        <span>{flash.text}</span>
      )}
      {undo && (
        <button
          type="button"
          className="toast-btn"
          onClick={async () => {
            setOpen(false);
            await undoDeleteAction(undo);
            router.refresh();
          }}
        >
          ביטול
        </button>
      )}
    </div>
  );
}
