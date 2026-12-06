"use client";

import { createContext, useCallback, useContext, useState, useTransition, type ReactNode } from "react";
import { restoreCostAction, restoreItemAction } from "./actions";

type Undo = { message: string; restore: () => Promise<void> };
const UndoContext = createContext<(undo: Undo) => void>(() => {});

/** Lets a delete button show "נמחק: <name> · ביטול" until tapped, closed or replaced. Wrap the part of the page that has delete buttons. */
export function UndoHost({ children }: { children: ReactNode }) {
  const [undo, setUndo] = useState<Undo | null>(null);
  const [pending, start] = useTransition();
  const show = useCallback((next: Undo) => {
    setUndo(next);
  }, []);
  return (
    <UndoContext.Provider value={show}>
      {children}
      {undo && (
        <div className="toast" role="status" data-testid="undo-toast">
          <span>{undo.message}</span>
          <button
            type="button"
            className="toast-btn"
            disabled={pending}
            onClick={() => start(async () => {
              await undo.restore();
              setUndo(null);
            })}
          >
            ביטול
          </button>
          <button type="button" className="toast-close" aria-label="סגירה" onClick={() => setUndo(null)}>✕</button>
        </div>
      )}
    </UndoContext.Provider>
  );
}

/** One tap deletes; the toast offers the undo. `kind` picks which restore action puts it back. */
export function DeleteWithUndo({
  action,
  kind,
  fields,
  label,
  name,
}: {
  action: (formData: FormData) => Promise<unknown>;
  kind: "item" | "cost";
  fields: { projectId: string; id: string };
  /** Accessible name of the ✕ button. */
  label: string;
  /** Shown in the toast. */
  name: string;
}) {
  const show = useContext(UndoContext);
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className="todo-delete"
      aria-label={label}
      disabled={pending}
      onClick={() => start(async () => {
        const data = new FormData();
        data.set("projectId", fields.projectId);
        data.set("id", fields.id);
        const deleted = await action(data);
        if (!deleted) return;
        const restore = kind === "item" ? restoreItemAction : restoreCostAction;
        show({ message: `נמחק: ${name}`, restore: () => restore(fields.projectId, deleted) });
      })}
    >
      ✕
    </button>
  );
}
