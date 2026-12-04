"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { afterSave } from "@/lib/nav";
import {
  addItem,
  addToList,
  adjustHave,
  adjustWant,
  cycleState,
  deleteItem,
  dismissSuggestion,
  haveAll,
  toggleNeedNow,
  updateItem,
  parseViewMode,
  VIEW_COOKIE,
  type ItemField,
} from "@/lib/inventory";
import { firstName } from "@/lib/users";

export type ItemFormState = {
  errors?: Partial<Record<ItemField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
};

const FIELDS: ItemField[] = ["name", "place", "category", "amount", "unit", "want", "counted", "storeId", "price", "note"];

async function signedIn(): Promise<boolean> {
  return !!(await auth())?.user?.email;
}

/** First name of the signed-in user, "" when not signed in. */
async function whoAmI(): Promise<string> {
  const user = (await auth())?.user;
  return user?.email ? firstName(user.name, user.email) : "";
}

/** Add (no `id` field) or edit (with `id`). Goes back to the list when saved. */
export async function saveItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  const id = String(formData.get("id") ?? "");
  const db = getDb();
  const result = id ? await updateItem(db, id, values) : await addItem(db, values, new Date(), await whoAmI());
  if (result.ok || "notFound" in result) {
    revalidatePath("/", "layout");
    redirect(afterSave(formData.get("from"), "/inventory"));
  }
  return { errors: result.errors, values };
}

export type RowAction =
  | { kind: "have"; direction: 1 | -1 }
  | { kind: "want"; direction: 1 | -1 }
  | { kind: "haveAll" }
  | { kind: "cart" }
  | { kind: "state" }
  | { kind: "addToList" }
  | { kind: "dismiss" };

/** Every tap on an item row. Each one is a single atomic change, so fast taps all count. */
export async function rowAction(id: string, action: RowAction) {
  if (!(await signedIn())) redirect("/login");
  const db = getDb();
  switch (action.kind) {
    case "have":
      await adjustHave(db, id, action.direction);
      break;
    case "want":
      await adjustWant(db, id, action.direction);
      break;
    case "haveAll":
      await haveAll(db, id);
      break;
    case "cart":
      await toggleNeedNow(db, id, await whoAmI());
      break;
    case "state":
      await cycleState(db, id);
      break;
    case "addToList":
      await addToList(db, id, await whoAmI());
      break;
    case "dismiss":
      await dismissSuggestion(db, id);
      break;
  }
  revalidatePath("/", "layout");
}

export async function deleteItemAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  await deleteItem(getDb(), String(formData.get("id") ?? ""));
  revalidatePath("/", "layout");
  redirect(afterSave(formData.get("from"), "/inventory"));
}

/** Remember the list view (by category or by store) for a year. */
export async function setViewAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const mode = parseViewMode(String(formData.get("view") ?? ""));
  (await cookies()).set(VIEW_COOKIE, mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/inventory");
}
