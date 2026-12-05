"use server";

import { revalidatePath } from "next/cache";
import { redirect, RedirectType } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { runSync, saveRiseupAccount, syncMessage } from "@/lib/riseup-run";
import { resetSettings, saveSettings, type SettingsErrors } from "@/lib/settings";

export type SettingsFormState = {
  errors?: SettingsErrors;
  saved?: boolean;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: { soonDays: string; windowDays: string };
};

export async function saveSettingsAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const values = {
    soonDays: String(formData.get("soonDays") ?? ""),
    windowDays: String(formData.get("windowDays") ?? ""),
  };
  const result = await saveSettings(getDb(), values, email);
  if (!result.ok) return { errors: result.errors, values };
  revalidatePath("/", "layout");
  return { saved: true, values };
}

export async function resetSettingsAction() {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  await resetSettings(getDb(), email);
  revalidatePath("/", "layout");
  redirect("/settings/shopping", RedirectType.replace);
}

export type AccountFormState = { error?: string; saved?: boolean; value?: string };

export async function saveRiseupAccountAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const value = String(formData.get("account") ?? "");
  const result = await saveRiseupAccount(getDb(), value, email);
  if (!result.ok) return { error: result.error, value };
  revalidatePath("/settings", "layout");
  return { saved: true, value: result.name };
}

export async function syncNowAction(): Promise<string> {
  if (!(await auth())?.user?.email) redirect("/login");
  const text = syncMessage(await runSync(getDb(), process.env, undefined, new Date(), true));
  revalidatePath("/", "layout");
  return text;
}
