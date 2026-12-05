"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { approveAll, approveTransaction, ignoreTransaction, listPending } from "@/lib/bank-inbox";
import { getDb } from "@/lib/db";
import { approvedFlash } from "@/lib/expense-flash";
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
  await approveTransaction(db, String(formData.get("id") ?? ""), paidBy, String(formData.get("category") ?? ""));
  done();
}

export async function ignoreAction(formData: FormData) {
  await me();
  await ignoreTransaction(getDb(), String(formData.get("id") ?? ""));
  done();
}

/** Approve all, then show the month they landed in with a toast. */
export async function approveAllAction() {
  const email = await me();
  const db = getDb();
  const dates = (await listPending(db)).map((tx) => tx.date);
  const count = await approveAll(db, email);
  const flash = approvedFlash(count, dates, todayIso(new Date()));
  await setFlash(flash);
  done(flash ? "/expenses" : "/expenses/inbox");
}
