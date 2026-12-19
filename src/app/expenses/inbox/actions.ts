"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { approveAll, approveTransaction, rememberPayer, getTransaction, ignoreMany, ignoreTransaction, listPending, parseChoices, parsePickedIds, unignoreMany, unignoreTransaction } from "@/lib/bank-inbox";
import { approveChosen, approveKnown, listKnownPending, rememberBusiness } from "@/lib/bank-business";
import { getDb } from "@/lib/db";
import { approvedFlash, approvedLanding, ignoredFlash, ignoredManyFlash } from "@/lib/expense-flash";
import { formatShekel } from "@/lib/expense-month";
import { todayIso } from "@/lib/expenses";
import { loadOtherUsers, resolvePayer } from "@/lib/users";
import { setFlash } from "../flash-cookie";

async function me(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}

function done(to = "/expenses/inbox") {
  revalidatePath("/expenses", "layout");
  redirect(to);
}

export async function approveAction(formData: FormData) {
  const email = await me();
  const db = getDb();
  const paidBy = resolvePayer(email, String(formData.get("paidBy") ?? ""), await loadOtherUsers(db, email));
  const id = String(formData.get("id") ?? "");
  const date = (await getTransaction(db, id))?.date;
  let flash;
  if ((await approveTransaction(db, id, paidBy, String(formData.get("category") ?? ""))) === "ok") {
    await rememberPayer(db, id, paidBy);
    await rememberBusiness(db, id, String(formData.get("category") ?? ""), paidBy);
    flash = approvedFlash(1, date ? [date] : [], todayIso(new Date()));
    await setFlash(flash);
  }
  done(approvedLanding(flash, (await listPending(db)).length));
}

export async function ignoreAction(formData: FormData) {
  await me();
  const db = getDb();
  const id = String(formData.get("id") ?? "");
  const tx = await getTransaction(db, id);
  if (tx && (await ignoreTransaction(db, id)) === "ok") {
    await setFlash(ignoredFlash(id, tx.businessName, formatShekel(tx.amount)));
  }
  done();
}

/** "ביטול" on the ignored toast: the transaction goes back to the inbox. */
export async function undoIgnoreAction(id: string): Promise<void> {
  await me();
  if ((await unignoreTransaction(getDb(), String(id))) === "ok") revalidatePath("/expenses", "layout");
}

/** Approve only the businesses approved before. */
export async function approveKnownAction() {
  const email = await me();
  const db = getDb();
  const known = [email, ...(await loadOtherUsers(db, email)).map((p) => p.email)];
  const dates = (await listKnownPending(db, known)).map((tx) => tx.date);
  const count = await approveKnown(db, known);
  const flash = approvedFlash(count, dates, todayIso(new Date()));
  await setFlash(flash);
  done(approvedLanding(flash, (await listPending(db)).length));
}

/** Approve all. Show the month with a toast when the inbox is empty, else stay. */
export async function approveAllAction() {
  const email = await me();
  const db = getDb();
  const dates = (await listPending(db)).map((tx) => tx.date);
  const known = [email, ...(await loadOtherUsers(db, email)).map((p) => p.email)];
  const count = await approveAll(db, email, new Date(), known);
  const flash = approvedFlash(count, dates, todayIso(new Date()));
  await setFlash(flash);
  done(approvedLanding(flash, (await listPending(db)).length));
}

/** "אישור" on the picked rows: each with the category and payer on its row. */
export async function approvePickedAction(picked: unknown) {
  const email = await me();
  const db = getDb();
  const others = await loadOtherUsers(db, email);
  const choices = parseChoices(picked).map((c) => ({ ...c, paidBy: resolvePayer(email, c.paidBy, others) }));
  const dates = await approveChosen(db, choices);
  const flash = approvedFlash(dates.length, dates, todayIso(new Date()));
  await setFlash(flash);
  done(approvedLanding(flash, (await listPending(db)).length));
}

/** "התעלם" on the picked rows. One toast, one "ביטול" for all of them. */
export async function ignorePickedAction(ids: unknown) {
  await me();
  await setFlash(ignoredManyFlash(await ignoreMany(getDb(), parsePickedIds(ids))));
  done();
}

/** "ביטול" on the toast after ignoring several: they all go back to the inbox. */
export async function undoIgnoreAllAction(ids: unknown): Promise<void> {
  await me();
  if ((await unignoreMany(getDb(), parsePickedIds(ids))) > 0) revalidatePath("/expenses", "layout");
}
