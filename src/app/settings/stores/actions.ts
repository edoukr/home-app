"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";
import { addStore, DELETED_MESSAGE, deleteStore, STALE_MESSAGE, updateStore, type StoreField, type StoreInput } from "@/lib/stores";

export type StoreFormState = {
  errors?: Partial<Record<StoreField, string>>;
  /** Set when someone else saved this store since the form was opened. */
  message?: string;
  /** The store was deleted since the form was opened: offer the list instead of a reload. */
  deleted?: boolean;
  /** Echoed back so a failed submit keeps what was typed. */
  input?: StoreInput;
};

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** Add (no `id` field) or edit (with `id`). Goes back to the list when saved. */
export async function saveStore(_prev: StoreFormState, formData: FormData): Promise<StoreFormState> {
  const input: StoreInput = {
    name: text(formData, "name"),
    kind: text(formData, "kind"),
    website: text(formData, "website"),
    note: text(formData, "note"),
    categories: formData.getAll("categories").map(String),
    isProjectDefault: formData.get("isProjectDefault") === "yes",
    senders: text(formData, "senders"),
  };
  const actor = await requireAdmin();
  const id = text(formData, "id");
  const db = getDb();
  const result = id ? await updateStore(db, id, input, actor, undefined, formData.has("version") ? text(formData, "version") : undefined) : await addStore(db, input, undefined, actor);
  if (!result.ok && "stale" in result) return { message: STALE_MESSAGE, input };
  if (!result.ok && "notFound" in result) return { message: DELETED_MESSAGE, deleted: true, input };
  if (result.ok) {
    revalidatePath("/", "layout");
    redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
  }
  return { errors: result.errors, input };
}

export async function deleteStoreAction(formData: FormData) {
  const actor = await requireAdmin();
  await deleteStore(getDb(), text(formData, "id"), actor);
  revalidatePath("/", "layout");
  redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
}
