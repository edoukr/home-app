"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { deleteAllProjectPhotos, deleteProjectPhoto } from "@/lib/project-photos";
import { getPhotoStore } from "@/lib/photo-store-server";
import {
  addProject,
  addProjectCost,
  addProjectItem,
  deleteProject,
  deleteProjectCost,
  deleteProjectItem,
  isKind,
  projectFormValues,
  setItemDone,
  STATUSES,
  updateProject,
  type CostField,
  type ItemField,
  type ProjectField,
} from "@/lib/projects";

export type ProjectFormState = {
  errors?: Partial<Record<ProjectField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

export type CostFormState = {
  errors?: Partial<Record<CostField, string>>;
  values?: Record<string, string>;
};

export type ItemFormState = {
  errors?: Partial<Record<ItemField, string>>;
  values?: Record<string, string>;
};

async function email(): Promise<string> {
  return (await auth())?.user?.email ?? "";
}

async function signedIn(): Promise<boolean> {
  return !!(await email());
}

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/** A change inside one project: its page, the projects list and the home screen. Not the whole app. */
function revalidateProject(id: string) {
  revalidatePath(`/projects/${id}`);
  revalidatePath("/projects");
  revalidatePath("/");
}

/** Add (no `id` field) or edit (with `id`). Goes to the project page when saved. */
export async function saveProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const values = Object.fromEntries(
    ["name", "status", "note", "budget", "version", ...STATUSES.map((_, i) => `date${i}`)].map((k) => [k, text(formData, k)]),
  );
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const db = getDb();
  const dates = Object.fromEntries(STATUSES.map((s, i) => [s, values[`date${i}`]]));
  const input = { name: values.name, status: values.status, note: values.note, budget: values.budget, dates };
  if (id) {
    const result = await updateProject(db, id, { ...input, version: values.version }, undefined, await email());
    if (result.ok || "notFound" in result) {
      revalidatePath("/", "layout");
      redirect(result.ok ? `/projects/${id}?saved=${Date.now()}` : "/projects", RedirectType.replace);
    }
    // Someone saved first: show their values (and the new version) instead of the old form.
    if (result.stale) {
      revalidatePath("/", "layout");
      return { errors: result.errors, values: projectFormValues(result.stale) };
    }
    return { errors: result.errors, values };
  }
  const added = await addProject(db, input, undefined, await email());
  if (added.ok) {
    revalidatePath("/", "layout");
    redirect(`/projects/${added.project.id}?added=1`, RedirectType.replace);
  }
  return { errors: added.errors, values };
}

export async function deleteProjectAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const id = text(formData, "id");
  await deleteAllProjectPhotos(getDb(), getPhotoStore(), id);
  await deleteProject(getDb(), id, await email());
  revalidatePath("/", "layout");
  redirect("/projects", RedirectType.replace);
}

export async function addItemAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const values = { text: text(formData, "text"), price: text(formData, "price"), storeId: text(formData, "storeId") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const kind = text(formData, "kind");
  if (!isKind(kind)) return { errors: { text: "משהו השתבש, נסו שוב" }, values };
  const result = await addProjectItem(getDb(), text(formData, "projectId"), kind, values, undefined, await email());
  if (result.ok || "notFound" in result) {
    revalidateProject(text(formData, "projectId"));
    return {};
  }
  return { errors: result.errors, values };
}

export async function toggleItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await setItemDone(getDb(), text(formData, "projectId"), text(formData, "id"), formData.get("done") === "true", await email());
  revalidateProject(text(formData, "projectId"));
}

export async function deleteItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProjectItem(getDb(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject(text(formData, "projectId"));
}

export async function addCostAction(_prev: CostFormState, formData: FormData): Promise<CostFormState> {
  const values = { text: text(formData, "text"), amount: text(formData, "amount") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const result = await addProjectCost(getDb(), text(formData, "projectId"), values, undefined, await email());
  if (result.ok || "notFound" in result) {
    revalidateProject(text(formData, "projectId"));
    return {};
  }
  return { errors: result.errors, values };
}

export async function deleteCostAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProjectCost(getDb(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject(text(formData, "projectId"));
}

export async function deletePhotoAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProjectPhoto(getDb(), getPhotoStore(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject(text(formData, "projectId"));
}
