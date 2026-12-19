"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { addToShopping, finishShopping, saveBoughtToPantry, setLineChecked, undoFinish, type AddResult, type FinishResult } from "@/lib/shopping";
import { refreshKitchen } from "@/lib/kitchen-paths";
import { loadMyName } from "@/lib/users";

/** Only the pages that show a shopping change, not the whole layout: each extra page is a background render. */
function refreshShopping(withExpenses = false) {
  refreshKitchen(revalidatePath);
  if (withExpenses) revalidatePath("/expenses", "layout");
}

async function email(): Promise<string> {
  const me = (await auth())?.user?.email;
  if (!me) redirect("/login");
  return me;
}

/** Tick or untick one line. False when the line is gone. */
export async function checkLineAction(key: string, checked: boolean): Promise<boolean> {
  const me = await email();
  const found = await setLineChecked(getDb(), key, checked, me);
  // A tick shows only on the shopping page.
  revalidatePath("/inventory/shopping");
  return found;
}

/** The add box: a pantry name bumps that item, anything else is a one-off line. */
export async function addLineAction(name: string): Promise<AddResult> {
  const user = (await auth())?.user;
  if (!user?.email) redirect("/login");
  const result = await addToShopping(getDb(), name, await loadMyName(getDb(), user.email, user.name), new Date(), user.email);
  if (result.ok) refreshShopping();
  return result;
}

/** "סיימנו קניות" for one store. */
export async function finishAction(storeId: string, amount: string): Promise<FinishResult> {
  const me = await email();
  const result = await finishShopping(getDb(), { storeId, amount, paidBy: me });
  if (result.ok) refreshShopping(true);
  return result;
}

/** "לשמור במלאי?" after shopping. */
export async function saveBoughtAction(names: string[]): Promise<number> {
  const user = (await auth())?.user;
  if (!user?.email) redirect("/login");
  const saved = await saveBoughtToPantry(getDb(), names, await loadMyName(getDb(), user.email, user.name), user.email);
  refreshShopping();
  return saved;
}

/** The undo toast. */
export async function undoAction(undoId: string) {
  const me = await email();
  await undoFinish(getDb(), undoId, me);
  refreshShopping(true);
}
