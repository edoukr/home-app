"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { approveAll, approveTransaction, ignoreTransaction } from "@/lib/bank-inbox";
import { getDb } from "@/lib/db";

async function me(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}

function done() {
  revalidatePath("/expenses", "layout");
  redirect("/expenses/inbox");
}

export async function approveAction(formData: FormData) {
  const email = await me();
  await approveTransaction(getDb(), String(formData.get("id") ?? ""), email, String(formData.get("category") ?? ""));
  done();
}

export async function ignoreAction(formData: FormData) {
  await me();
  await ignoreTransaction(getDb(), String(formData.get("id") ?? ""));
  done();
}

export async function approveAllAction() {
  const email = await me();
  await approveAll(getDb(), email);
  done();
}
