"use server";

import { refresh, revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { deleteAllProjectPhotos, deleteProjectPhoto } from "@/lib/project-photos";
import { getPhotoStore } from "@/lib/photo-store-server";
import {
  addProject,
  advanceStage,
  addProjectCost,
  addProjectItem,
  buyProjectItem,
  deleteProject,
  restoreProject,
  restoreProjectCost,
  restoreProjectItem,
  deleteProjectCost,
  deleteProjectItem,
  mergeStale,
  decodeStageState,
  getProject,
  GONE_ITEM,
  GONE_PROJECT,
  isKind,
  projectFormValues,
  restoreStage,
  setItemDone,
  staleMessage,
  STATUSES,
  updateProject,
  updateProjectCost,
  updateProjectItem,
  type CostField,
  type ItemField,
  type ProjectErrors,
} from "@/lib/projects";

export type ProjectFormState = {
  errors?: ProjectErrors;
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

const FIELDS = ["name", "status", "note", "budget", ...STATUSES.map((_, i) => `date${i}`)];

const text = (form: FormData, key: string) => String(form.get(key) ?? "");

/**
 * A change inside one project: refresh the page the person is on. Other pages are dynamic and
 * load fresh when opened; `revalidatePath` would drop the whole router cache and make the phone
 * re-fetch every room in the background (#707).
 */
function revalidateProject() {
  refresh();
}

/** Add (no `id` field) or edit (with `id`). Goes to the project page when saved. */
export async function saveProject(_prev: ProjectFormState, formData: FormData): Promise<ProjectFormState> {
  const values = Object.fromEntries(
    ["name", "status", "note", "budget", "version", ...STATUSES.map((_, i) => `date${i}`)].map((k) => [k, text(formData, k)]),
  );
  // What the form was loaded with, to tell my edits from theirs on a conflict.
  const base = Object.fromEntries(FIELDS.map((k) => [k, text(formData, `base_${k}`)]));
  const hasBase = text(formData, "base_name") !== "";
  const echo = { ...values, ...Object.fromEntries(FIELDS.map((k) => [`base_${k}`, base[k]])) };
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = text(formData, "id");
  const db = getDb();
  const dates = Object.fromEntries(STATUSES.map((s, i) => [s, values[`date${i}`]]));
  const input = { name: values.name, status: values.status, note: values.note, budget: values.budget, dates };
  if (id) {
    const result = await updateProject(db, id, { ...input, version: values.version }, undefined, await email());
    // Deleted by the other person: keep what was typed and say why.
    if ("notFound" in result) return { errors: { name: GONE_PROJECT }, values: echo };
    if (result.ok) {
      revalidatePath("/", "layout");
      // Moving back dropped dates: the toast offers an undo that puts them back.
      const undo = result.undo ? `&undo=${encodeURIComponent(result.undo)}` : "";
      redirect(`/projects/${id}?saved=${Date.now()}${undo}`, RedirectType.replace);
    }
    // Someone saved first: keep what was typed, take their version, and say what they changed.
    if (result.stale) {
      revalidatePath("/", "layout");
      const theirs = projectFormValues(result.stale);
      // No base (an old form): treat my values as the base, so nothing of mine is replaced.
      const merged = mergeStale(hasBase ? base : values, values, theirs);
      const baseNow = Object.fromEntries(FIELDS.map((k) => [`base_${k}`, theirs[k] ?? ""]));
      return {
        errors: { ...result.errors, version: staleMessage(merged.theirChanges, merged.conflicts) },
        values: { ...merged.values, ...baseNow, version: theirs.version },
      };
    }
    return { errors: result.errors, values: echo };
  }
  const added = await addProject(db, input, undefined, await email());
  if (added.ok) {
    revalidatePath("/", "layout");
    redirect(`/projects/${added.project.id}?added=1`, RedirectType.replace);
  }
  return { errors: added.errors, values };
}

/** `done`: where to go next (the client picks back or replace, so back skips the deleted project's page). */
export type DeleteProjectState = { done?: string };

export async function deleteProjectAction(_prev: DeleteProjectState, formData: FormData): Promise<DeleteProjectState> {
  if (!(await signedIn())) redirect("/login");
  const id = text(formData, "id");
  // Soft delete: the undo brings everything back. Projects deleted long ago are purged now, photos too.
  const purged = await deleteProject(getDb(), id, await email());
  for (const old of purged) await deleteAllProjectPhotos(getDb(), getPhotoStore(), old);
  // No revalidate here: it would re-render the project page as "not found" before the client leaves it.
  // The client loads the list fresh instead.
  return { done: `/projects?deleted=${encodeURIComponent(id)}` };
}

export async function restoreProjectAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const id = text(formData, "id");
  await restoreProject(getDb(), id, await email());
  revalidatePath("/", "layout");
  redirect(`/projects/${id}`, RedirectType.replace);
}

export async function addItemAction(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const values = { text: text(formData, "text"), price: text(formData, "price"), storeId: text(formData, "storeId") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const kind = text(formData, "kind");
  if (!isKind(kind)) return { errors: { text: "משהו השתבש, נסו שוב" }, values };
  const result = await addProjectItem(getDb(), text(formData, "projectId"), kind, values, undefined, await email());
  if ("notFound" in result) return { errors: { text: GONE_PROJECT }, values };
  if (result.ok) {
    revalidateProject();
    return {};
  }
  return { errors: result.errors, values };
}

/** Edit one task or to-buy item in place. */
export async function editItemAction(formData: FormData): Promise<ItemFormState> {
  const values = { text: text(formData, "text"), price: text(formData, "price"), storeId: text(formData, "storeId") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const projectId = text(formData, "projectId");
  const result = await updateProjectItem(getDb(), projectId, text(formData, "id"), values, await email());
  if ("notFound" in result) {
    // Keep the edit open with the typed text; say whether the project or only the line is gone.
    const message = (await getProject(getDb(), projectId)) ? GONE_ITEM : GONE_PROJECT;
    return { errors: { text: message }, values };
  }
  if (result.ok) {
    revalidateProject();
    return {};
  }
  return { errors: result.errors, values };
}

/** Undo of a move back a stage: the stage and its dates as they were. */
export async function undoStageAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const id = text(formData, "id");
  const state = decodeStageState(text(formData, "undo"));
  if (state) await restoreStage(getDb(), id, state, undefined, await email());
  revalidatePath("/", "layout");
  redirect(`/projects/${id}`, RedirectType.replace);
}

/** One tap to the next stage. `markAll` (finishing) also ticks every open task and to-buy item. */
export async function advanceStageAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const id = text(formData, "id");
  const result = await advanceStage(getDb(), id, formData.get("markAll") === "true", undefined, await email());
  revalidatePath("/", "layout");
  const to = result.ok ? `/projects/${id}?moved=${Date.now()}&undo=${encodeURIComponent(result.undo)}` : `/projects/${id}`;
  redirect(to, RedirectType.replace);
}

export async function toggleItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await setItemDone(getDb(), text(formData, "projectId"), text(formData, "id"), formData.get("done") === "true", await email());
  revalidateProject();
}

/** Ticks a priced to-buy item as bought and logs what was paid as an office expense (#912). Returns an error text, or undefined. */
export async function buyItemAction(formData: FormData): Promise<string | undefined> {
  if (!(await signedIn())) return "צריך להתחבר מחדש";
  const result = await buyProjectItem(getDb(), text(formData, "projectId"), text(formData, "id"), text(formData, "amount"), await email());
  if ("notFound" in result) return GONE_ITEM;
  if (!result.ok) return result.error;
  revalidateProject();
  return undefined;
}

/** Deletes at once. Returns what was deleted, for the undo toast (undefined when it was already gone). */
export async function deleteItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const item = await deleteProjectItem(getDb(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject();
  return item;
}

export async function restoreItemAction(projectId: string, item: unknown) {
  if (!(await signedIn())) redirect("/login");
  await restoreProjectItem(getDb(), projectId, item, await email());
  revalidateProject();
}

export async function addCostAction(_prev: CostFormState, formData: FormData): Promise<CostFormState> {
  const values = { text: text(formData, "text"), amount: text(formData, "amount") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const result = await addProjectCost(getDb(), text(formData, "projectId"), values, undefined, await email());
  if ("notFound" in result) return { errors: { text: GONE_PROJECT }, values };
  if (result.ok) {
    revalidateProject();
    return {};
  }
  return { errors: result.errors, values };
}

/** Edit one typed cost in place. */
export async function editCostAction(formData: FormData): Promise<CostFormState> {
  const values = { text: text(formData, "text"), amount: text(formData, "amount") };
  if (!(await signedIn())) return { errors: { text: "צריך להתחבר מחדש" }, values };
  const projectId = text(formData, "projectId");
  const result = await updateProjectCost(getDb(), projectId, text(formData, "id"), values, await email());
  if ("notFound" in result) {
    const message = (await getProject(getDb(), projectId)) ? GONE_ITEM : GONE_PROJECT;
    return { errors: { text: message }, values };
  }
  if (result.ok) {
    revalidateProject();
    return {};
  }
  return { errors: result.errors, values };
}

/** Deletes at once. Returns what was deleted, for the undo toast. */
export async function deleteCostAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const cost = await deleteProjectCost(getDb(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject();
  return cost;
}

export async function restoreCostAction(projectId: string, cost: unknown) {
  if (!(await signedIn())) redirect("/login");
  await restoreProjectCost(getDb(), projectId, cost, await email());
  revalidateProject();
}

export async function deletePhotoAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteProjectPhoto(getDb(), getPhotoStore(), text(formData, "projectId"), text(formData, "id"), await email());
  revalidateProject();
}
