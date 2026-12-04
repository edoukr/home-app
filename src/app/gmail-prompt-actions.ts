"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { dismissConnectLine } from "@/lib/gmail-accounts";

export async function dismissConnectLineAction() {
  const email = (await auth())?.user?.email;
  if (!email) return;
  await dismissConnectLine(getDb(), email);
  revalidatePath("/");
}
