"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { addChore, deleteChore, markDone, undoDone, updateChore, type ChoreField } from "@/lib/chores";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";

export type ChoreFormState = {
  errors?: Partial<Record<ChoreField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export type DoneState = { logId: string; previous: number | null } | null;

async function email(): Promise<string | undefined> {
  return (await auth())?.user?.email ?? undefined;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** Tap = done. Returns what the toast needs to undo it. */
export async function doneAction(id: string): Promise<DoneState> {
  const by = await email();
  if (!by) return null;
  const result = await markDone(getDb(), id, by);
  revalidatePath("/", "layout");
  return result ?? null;
}

export async function undoAction(id: string, logId: string, previous: number | null): Promise<void> {
  if (!(await email())) return;
  await undoDone(getDb(), id, logId, typeof previous === "number" ? previous : null);
  revalidatePath("/", "layout");
}

/** Home card: done, no toast. */
export async function doneFormAction(formData: FormData): Promise<void> {
  await doneAction(text(formData, "id"));
}

export async function saveChore(_prev: ChoreFormState, formData: FormData): Promise<ChoreFormState> {
  const values = Object.fromEntries(["name", "intervalDays", "effort", "minutes"].map((k) => [k, text(formData, k)]));
  if (!(await email())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const to = afterSave(text(formData, "from"), "/chores/all");
  const db = getDb();
  const result = id ? await updateChore(db, id, values) : await addChore(db, values);
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    redirect(to);
  }
  return { errors: result.errors, values };
}

export async function deleteChoreAction(formData: FormData): Promise<void> {
  if (!(await email())) redirect("/login");
  await deleteChore(getDb(), text(formData, "id"));
  revalidatePath("/", "layout");
  redirect(afterSave(text(formData, "from"), "/chores/all"));
}
