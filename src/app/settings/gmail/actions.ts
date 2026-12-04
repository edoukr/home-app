"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { disconnectAccount } from "@/lib/gmail-accounts";

export async function disconnectGmailAction() {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  await disconnectAccount(getDb(), email);
  redirect("/settings/gmail?msg=disconnected");
}
