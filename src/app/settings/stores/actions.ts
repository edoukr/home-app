"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";
import { addStore, deleteStore, STALE_MESSAGE, updateStore, type StoreField, type StoreInput } from "@/lib/stores";

export type StoreFormState = {
  errors?: Partial<Record<StoreField, string>>;
  /** Set when someone else saved this store since the form was opened. */
  message?: string;
  /** Echoed back so a failed submit keeps what was typed. */
  input?: StoreInput;
};

async function email(): Promise<string> {
  return (await auth())?.user?.email ?? "";
}

async function signedIn(): Promise<boolean> {
  return !!(await email());
}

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
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, input };
  const id = text(formData, "id");
  const db = getDb();
  const result = id ? await updateStore(db, id, input, await email(), undefined, formData.has("version") ? text(formData, "version") : undefined) : await addStore(db, input, undefined, await email());
  if (!result.ok && "stale" in result) return { message: STALE_MESSAGE, input };
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
  }
  return { errors: result.errors, input };
}

export async function deleteStoreAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteStore(getDb(), text(formData, "id"), await email());
  revalidatePath("/", "layout");
  redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
}
