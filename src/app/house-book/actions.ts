"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addAppliance, deleteAppliance, updateAppliance, type ApplianceField } from "@/lib/house-book";

export type ApplianceFormState = {
  errors?: Partial<Record<ApplianceField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

const FIELDS = ["name", "place", "boughtOn", "warrantyUntil", "techName", "techPhone", "notes", "maintTask", "maintEvery"];
const text = (form: FormData, key: string) => String(form.get(key) ?? "");

async function email(): Promise<string | undefined> {
  return (await auth())?.user?.email ?? undefined;
}

export async function saveAppliance(_prev: ApplianceFormState, formData: FormData): Promise<ApplianceFormState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, text(formData, k)]));
  const actor = await email();
  if (!actor) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const db = getDb();
  const result = id ? await updateAppliance(db, id, values, actor) : await addAppliance(db, values, undefined, actor);
  if ("notFound" in result) return { errors: { name: "הפריט נמחק בינתיים" }, values };
  if (result.ok) {
    revalidatePath("/", "layout");
    redirect("/house-book", RedirectType.replace);
  }
  return { errors: result.errors, values };
}

export async function deleteApplianceAction(formData: FormData): Promise<void> {
  const actor = await email();
  if (!actor) redirect("/login");
  await deleteAppliance(getDb(), text(formData, "id"), actor);
  revalidatePath("/", "layout");
  redirect("/house-book", RedirectType.replace);
}
