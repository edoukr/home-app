"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addRepair, deleteRepair, fixRepair, updateRepair, type RepairField } from "@/lib/repairs";

export type RepairFormState = {
  errors?: Partial<Record<RepairField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: { name: string; note: string };
};

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

async function email(): Promise<string | undefined> {
  return (await auth())?.user?.email ?? undefined;
}

function back(): never {
  revalidatePath("/chores");
  redirect("/chores", RedirectType.replace);
}

export async function saveRepair(_prev: RepairFormState, formData: FormData): Promise<RepairFormState> {
  const values = { name: text(formData, "name"), note: text(formData, "note") };
  const actor = await email();
  if (!actor) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const db = getDb();
  const result = id ? await updateRepair(db, id, values, actor) : await addRepair(db, values, undefined, actor);
  if ("notFound" in result) return { errors: { name: "התיקון כבר סומן כתוקן או נמחק" }, values };
  if (result.ok) back();
  return { errors: result.errors, values };
}

export async function fixRepairAction(formData: FormData): Promise<void> {
  const actor = await email();
  if (!actor) redirect("/login");
  await fixRepair(getDb(), text(formData, "id"), undefined, actor);
  revalidatePath("/chores");
}

export async function deleteRepairAction(formData: FormData): Promise<void> {
  const actor = await email();
  if (!actor) redirect("/login");
  await deleteRepair(getDb(), text(formData, "id"), actor);
  back();
}
