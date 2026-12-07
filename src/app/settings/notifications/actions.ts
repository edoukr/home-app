"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { pushSender } from "@/app/push-sender";
import { getDb } from "@/lib/db";
import { sendTest } from "@/lib/notify";
import { removeSubscription, savePref, saveSubscription, type SubscribeResult } from "@/lib/push";

async function me(): Promise<string> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  return email;
}

/** This phone allowed notifications: remember it for the signed-in person. */
export async function subscribeAction(subscription: unknown): Promise<SubscribeResult> {
  return saveSubscription(getDb(), await me(), subscription);
}

/** This phone turned notifications off. */
export async function unsubscribeAction(endpoint: string): Promise<void> {
  await removeSubscription(getDb(), await me(), String(endpoint));
}

/** One switch, for the signed-in person only. */
export async function setPrefAction(type: string, on: boolean): Promise<boolean> {
  return savePref(getDb(), await me(), type, on === true);
}

/** A test message to all my phones. Returns how many got it. */
export async function testAction(): Promise<number> {
  return sendTest(getDb(), pushSender(), await me());
}
