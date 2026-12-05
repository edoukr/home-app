"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { disconnectAccount } from "@/lib/gmail-accounts";

/** A person disconnects their own Gmail from the privacy page. */
export async function disconnectFromPrivacyAction() {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  await disconnectAccount(getDb(), email);
  redirect("/privacy?gmail=disconnected");
}
