"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition, type ReactNode } from "react";
import { addGoneToListAction } from "./actions";

/** For a row action that came back "gone": the toast to render, and the function to call with the result. */
export function useGone(name: string): [ReactNode, (result: { gone?: true }) => void] {
  const [gone, setGone] = useState(false);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  // The row stays until the toast closes, then the list loads fresh and it is gone.
  const close = () => {
    setGone(false);
    router.refresh();
  };
  const node = gone ? (
    <div className="toast" role="alert" data-testid="row-gone">
      <span>{name} נמחק בינתיים</span>
      <button
        type="button"
        className="toast-link"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            await addGoneToListAction(name);
            close();
          })
        }
      >
        להוסיף לרשימה
      </button>
      <button type="button" className="toast-close" aria-label="סגירה" onClick={close}>✕</button>
    </div>
  ) : null;
  const report = useCallback((result: { gone?: true }) => {
    if (result.gone) setGone(true);
  }, []);
  return [node, report];
}
