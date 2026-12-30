"use client";

import { useActionState } from "react";
import { useSaveExit } from "@/app/use-save-exit";
import { ConfirmDelete } from "@/app/projects/confirm-delete";
import { deleteStoreAction, type StoreFormState } from "../actions";

export function DeleteStore({ id, from }: { id: string; from?: string | null }) {
  const [state, action] = useActionState<StoreFormState, FormData>(deleteStoreAction, {});
  useSaveExit(state.done, true);
  return (
    <ConfirmDelete
      action={action}
      fields={{ id, ...(from ? { from } : {}) }}
      label="מחיקת מקום קנייה"
      question="למחוק? פריטים שהיו שלו יחזרו לברירת המחדל של הקטגוריה."
    />
  );
}
