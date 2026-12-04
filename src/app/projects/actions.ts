"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import {
  addProject,
  addProjectItem,
  deleteProject,
  deleteProjectItem,
  isKind,
  setItemDone,
  updateProject,
  type ItemField,
  type ProjectField,
} from "@/lib/projects";

export type ProjectFormState = {
  errors?: Partial<Record<ProjectField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export type ItemFormState = {
  errors?: Partial<Record<ItemField, string>>;
  values?: Record<string, string>;
};

async function signedIn(): Promise<boolean> {
  return !!(await auth())?.user?.email;
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** Add (no `id` field) or edit (with `id`). Goes to the project page when saved. */
export async function saveProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const values = Object.fromEntries(["name", "status", "note"].map((k) => [k, text(formData, k)]));
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const db = getDb();
  if (id) {
    const result = await updateProject(db, id, values);
    if (result.ok || "notFound" in result) {
      revalidatePath("/", "layout");
      redirect(result.ok ? `/projects/${id}` : "/projects");
    }
    return { errors: result.errors, values };
  }
  const added = await addProject(db, values);
  if (added.ok) {
    revalidatePath("/", "layout");
    redirect(`/projects/${added.project.id}?added=1`);
  }
  return { errors: added.errors, values };
}

export async function deleteProjectAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProject(getDb(), text(formData, "id"));
  revalidatePath("/", "layout");
  redirect("/projects");
}

export async function addItemAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const values = { text: text(formData, "text"), price: text(formData, "price"), storeId: text(formData, "storeId") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const kind = text(formData, "kind");
  if (!isKind(kind)) return { errors: { text: "משהו השתבש, נסו שוב" }, values };
  const result = await addProjectItem(getDb(), text(formData, "projectId"), kind, values);
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    return {};
  }
  return { errors: result.errors, values };
}

export async function toggleItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await setItemDone(getDb(), text(formData, "projectId"), text(formData, "id"), formData.get("done") === "true");
  revalidatePath("/", "layout");
}

export async function deleteItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProjectItem(getDb(), text(formData, "projectId"), text(formData, "id"));
  revalidatePath("/", "layout");
}
