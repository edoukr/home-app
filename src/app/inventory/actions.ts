"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { afterSave, safeFrom } from "@/lib/nav";
import { addAnotherUrl, savedItemUrl, duplicateOf, LAST_PLACE_COOKIE, type DuplicateInfo } from "@/lib/inventory-add";
import {
  addItem,
  addBought,
  undoSuggestion,
  addToList,
  deleteItemsWithUndo,
  getItem,
  undoBought,
  undoDelete,
  undoTakenText,
  type BoughtLine,
  type BoughtResult,
  type DeleteResult,
  dismissSuggestion,
  isStockState,
  parseQuantity,
  quantityError,
  setAmount,
  setOnList,
  setState,
  updateItem,
  parseViewMode,
  VIEW_COOKIE,
  type ItemField,
} from "@/lib/inventory";
import { refreshKitchen } from "@/lib/kitchen-paths";
import { addToShopping, promoteOneOff, takeOverOneOff } from "@/lib/shopping";
import { addStarterItems, starterResultText } from "@/lib/starter-pantry";
import { loadMyName } from "@/lib/users";
import { recordAdd } from "@/lib/usage-events";
import { userLabel } from "@/lib/web-metrics";

export type ItemFormState = {
  errors?: Partial<Record<ItemField, string>>;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: Record<string, string>;
  /** The pantry already has an item with this name. */
  duplicate?: DuplicateInfo;
  /** The item was deleted while the form was open. */
  gone?: boolean;
  /** Saved: where the form goes next (the client picks back or replace). */
  done?: string;
};

const FIELDS: ItemField[] = ["name", "place", "category", "amount", "unit", "want", "min", "counted", "storeId", "price", "note"];

async function signedIn(): Promise<boolean> {
  return !!(await auth())?.user?.email;
}

/** First name of the signed-in user, "" when not signed in. */
async function whoAmI(): Promise<string> {
  const user = (await auth())?.user;
  return user?.email ? loadMyName(getDb(), user.email, user.name) : "";
}

/** Email of the signed-in user, "" when not signed in. Written to the audit log. */
async function emailOf(): Promise<string> {
  return (await auth())?.user?.email ?? "";
}

/** Add (no `id` field) or edit (with `id`). Goes back to the list when saved. */
export async function saveItem(_prev: ItemFormState, formData: FormData): Promise<ItemFormState> {
  const values = Object.fromEntries(FIELDS.map((k) => [k, String(formData.get(k) ?? "")]));
  if (!(await signedIn())) return { errors: { name: "צריך להתחבר מחדש" }, values };
  // "Add it again" after the item was deleted: same form, without the id.
  const asNew = !!formData.get("asNew");
  const id = asNew ? "" : String(formData.get("id") ?? "");
  const db = getDb();
  const actor = await emailOf();
  // Adding or renaming: the name must not be taken by another item.
  const duplicate = await duplicateOf(db, values.name, id);
  if (duplicate) return { duplicate, values };
  const added = id ? undefined : await addItem(db, values, new Date(), await whoAmI(), actor);
  const result = added ?? (await updateItem(db, id, values, actor));
  // Saved from a one-off line on the list: the new item takes the line's place.
  const oneOffId = String(formData.get("oneOff") ?? "");
  if (added?.ok && oneOffId) await promoteOneOff(db, oneOffId, added.item.id, await whoAmI(), actor);
  // Same name as a one-off line (e.g. added from search): the same swap.
  else if (added?.ok) await takeOverOneOff(db, added.item.name, added.item.id, await whoAmI(), actor);
  // Deleted while editing: say so and keep what was typed.
  if ("notFound" in result) return { gone: true, values };
  if (result.ok) {
    refreshKitchen(revalidatePath);
    const from = safeFrom(formData.get("from"));
    if (added?.ok) await recordAdd(db, "item", formData.get("openMs"), userLabel(actor), new Date());
    if (!id) {
      // Remember the place for the next new item.
      (await cookies()).set(LAST_PLACE_COOKIE, values.place, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
      // Adding from the list's own button: stay on a fresh form to add another.
      if (!from && !asNew) redirect(addAnotherUrl(values.name, new Date()), RedirectType.replace);
    }
    // "Add it again": the edit page of the deleted item is gone, so leave from the server.
    const to = savedItemUrl(afterSave(from, "/inventory"), added?.ok ? added.item.id : id, values.name);
    if (asNew) redirect(to, RedirectType.replace);
    return { done: to };
  }
  return { errors: result.errors, values };
}

export type RowAction =
  | { kind: "amount"; value: string }
  | { kind: "state"; state: string }
  | { kind: "list"; on: boolean }
  | { kind: "addToList" }
  | { kind: "dismiss" };

/** Every change from a row: "ספירה" amounts and states, the "צריך לקנות" tick, suggestions. Each one is a single atomic change. */
export async function rowAction(id: string, action: RowAction): Promise<{ error?: string; gone?: true }> {
  if (!(await signedIn())) redirect("/login");
  const db = getDb();
  // The other phone deleted it: say so instead of dropping the tap.
  // No refresh here: the row (and the toast inside it) would vanish. The toast refreshes when it closes.
  if (!(await getItem(db, id))) return { gone: true };
  const actor = await emailOf();
  switch (action.kind) {
    case "amount": {
      const amount = parseQuantity(action.value);
      if (amount === undefined) return { error: quantityError(action.value) };
      await setAmount(db, id, amount, new Date(), actor);
      break;
    }
    case "state":
      if (isStockState(action.state)) await setState(db, id, action.state, actor);
      break;
    case "list":
      await setOnList(db, id, action.on, await whoAmI(), actor);
      break;
    case "addToList":
      await addToList(db, id, await whoAmI(), actor);
      break;
    case "dismiss":
      await dismissSuggestion(db, id);
      break;
  }
  refreshKitchen(revalidatePath);
  return {};
}

/** The "ביטול" on the toast after a suggestion's "הוסף לרשימה" or "לא צריך". */
export async function undoSuggestionAction(id: string, kind: "add" | "dismiss"): Promise<void> {
  if (!(await signedIn())) redirect("/login");
  await undoSuggestion(getDb(), id, kind, await emailOf());
  refreshKitchen(revalidatePath);
}

/** "להוסיף לרשימה" on the "deleted by now" toast: a one-off line with the same name. */
export async function addGoneToListAction(name: string): Promise<void> {
  if (!(await signedIn())) redirect("/login");
  await addToShopping(getDb(), name, await whoAmI(), new Date(), await emailOf());
  refreshKitchen(revalidatePath);
}

/** "עדכון המלאי" in קניתי. */
export async function boughtAction(lines: BoughtLine[]): Promise<BoughtResult> {
  if (!(await signedIn())) redirect("/login");
  const me = await emailOf();
  const result = await addBought(getDb(), lines.slice(0, 500), me, me);
  refreshKitchen(revalidatePath);
  return result;
}

/** The "ביטול" on the toast after "עדכון המלאי". */
export async function undoBoughtAction(undoId: string): Promise<void> {
  if (!(await signedIn())) redirect("/login");
  await undoBought(getDb(), undoId, await emailOf());
  refreshKitchen(revalidatePath);
}

/** `done`: where to go next (the client picks back or replace, so back skips the deleted item's page). */
export type DeleteItemState = { done?: string };

export async function deleteItemAction(_prev: DeleteItemState, formData: FormData): Promise<DeleteItemState> {
  if (!(await signedIn())) redirect("/login");
  const me = await emailOf();
  const result = await deleteItemsWithUndo(getDb(), [String(formData.get("id") ?? "")], me, me);
  // No revalidate here: it would re-render the item page as "not found" before the client leaves it.
  // The client loads the list fresh instead.
  // The list shows the undo toast from these two query values.
  const back = afterSave(formData.get("from"), "/inventory");
  const to = back.startsWith("/inventory") && !back.startsWith("/inventory/") ? back : "/inventory";
  const flag = result.undoId ? `${to.includes("?") ? "&" : "?"}undo=${result.undoId}&gone=${encodeURIComponent(result.text)}` : "";
  return { done: `${to}${flag}` };
}

/** Delete the rows picked in select mode. Stays on the list and returns what the undo toast needs. */
export async function deleteItemsAction(ids: string[]): Promise<DeleteResult> {
  if (!(await signedIn())) redirect("/login");
  const me = await emailOf();
  const result = await deleteItemsWithUndo(getDb(), ids, me, me);
  refreshKitchen(revalidatePath);
  return result;
}

/** The "ביטול" on the delete toast. */
export async function undoDeleteAction(undoId: string): Promise<string> {
  if (!(await signedIn())) redirect("/login");
  const me = await emailOf();
  const { taken } = await undoDelete(getDb(), undoId, me, me);
  refreshKitchen(revalidatePath);
  // Items whose name was added again stay out; the toast says so.
  return undoTakenText(taken);
}

/** Add the ticked starter basics, then back to the pantry with a note of what happened. */
export async function addStarterAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const names = formData.getAll("name").map(String);
  const result = await addStarterItems(getDb(), names, formData.getAll("missing").map(String), new Date(), await whoAmI(), await emailOf());
  refreshKitchen(revalidatePath);
  redirect(`/inventory?starter=${encodeURIComponent(starterResultText(result))}`, RedirectType.replace);
}

/** Remember the list view (by category or by store) for a year. */
export async function setViewAction(formData: FormData) {
  if (!(await signedIn())) redirect("/login");
  const mode = parseViewMode(String(formData.get("view") ?? ""));
  (await cookies()).set(VIEW_COOKIE, mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/inventory");
}
