"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { approveAll, approveTransaction, ignoreTransaction, listPending } from "@/lib/bank-inbox";
import { approveKnown, listKnownPending, rememberBusiness } from "@/lib/bank-business";
import { getDb } from "@/lib/db";
import { approvedFlash, approvedLanding } from "@/lib/expense-flash";
import { todayIso } from "@/lib/expenses";
import { loadOtherUsers } from "@/lib/users";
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
  const id = String(formData.get("id") ?? "");
  if ((await approveTransaction(db, id, email, String(formData.get("category") ?? ""))) === "ok") {
    await rememberBusiness(db, id, String(formData.get("category") ?? ""), email);
  }
  done();
}

export async function ignoreAction(formData: FormData) {
  await me();
  await ignoreTransaction(getDb(), String(formData.get("id") ?? ""));
  done();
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
  const count = await approveAll(db, email);
  const flash = approvedFlash(count, dates, todayIso(new Date()));
  await setFlash(flash);
  done(approvedLanding(flash, (await listPending(db)).length));
}
