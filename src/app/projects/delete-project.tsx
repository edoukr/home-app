"use client";

import { useActionState } from "react";
import { useSaveExit } from "@/app/use-save-exit";
import { deleteProjectAction, type DeleteProjectState } from "./actions";
import { ConfirmDelete } from "./confirm-delete";

/** "מחיקת פרויקט" with a confirm. After it, back goes to the page before the list, not to the list again. */
export function DeleteProject({ id, question }: { id: string; question: string }) {
  const [state, action] = useActionState<DeleteProjectState, FormData>(deleteProjectAction, {});
  useSaveExit(state.done, true);
  return <ConfirmDelete action={action} fields={{ id }} label="מחיקת פרויקט" question={question} />;
}
