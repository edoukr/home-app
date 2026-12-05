"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";
import { addStore, deleteStore, sendersText, storeVersion, updateStore, type Store, type StoreField, type StoreInput } from "@/lib/stores";

export type StoreFormState = {
  errors?: Partial<Record<StoreField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  input?: StoreInput;
  /** Set when the form was stale: the version of the values now shown. */
  version?: string;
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
  const version = text(formData, "version");
  const db = getDb();
  const result = id ? await updateStore(db, id, { ...input, version: version || undefined }, await email()) : await addStore(db, input, undefined, await email());
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
  }
  // Someone saved first: show their values (and the new version) instead of the old form.
  const s = "stale" in result ? (result.stale as Store | undefined) : undefined;
  if (s) {
    const fresh = { name: s.name, kind: s.kind, website: s.website, note: s.note, categories: s.categories, isProjectDefault: s.isProjectDefault, senders: sendersText(s.senders) };
    return { errors: result.errors, input: fresh, version: storeVersion(s) };
  }
  return { errors: result.errors, input };
}

export async function deleteStoreAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteStore(getDb(), text(formData, "id"), await email());
  revalidatePath("/", "layout");
  redirect(afterSave(formData.get("from"), "/settings/stores"), RedirectType.replace);
}
