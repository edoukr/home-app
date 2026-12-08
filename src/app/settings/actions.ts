"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/app/settings/require-admin";
import { listAccountRows, saveAccountPayers } from "@/lib/bank-inbox";
import { getDb } from "@/lib/db";
import { saveHiddenActions } from "@/lib/home-actions";
import { loadPeople } from "@/lib/users";
import { saveDisplayName } from "@/lib/people";
import { runSync, saveRiseupOwner, syncOutcome } from "@/lib/riseup-run";
import { resetSettings, saveSettings, type SettingsErrors } from "@/lib/settings";

export type SettingsFormState = {
  errors?: SettingsErrors;
  saved?: boolean;
  /** Set after "back to defaults", so the form can say so. */
  reset?: boolean;
  /** Echoed back so a failed submit keeps what was typed. */
  values?: { soonDays: string; windowDays: string };
};

export async function saveSettingsAction(_prev: SettingsFormState, formData: FormData): Promise<SettingsFormState> {
  const email = await requireAdmin();
  const values = {
    soonDays: String(formData.get("soonDays") ?? ""),
    windowDays: String(formData.get("windowDays") ?? ""),
  };
  const result = await saveSettings(getDb(), values, email);
  if (!result.ok) return { errors: result.errors, values };
  revalidatePath("/", "layout");
  return { saved: true, values };
}

export async function resetSettingsAction(): Promise<SettingsFormState> {
  const email = await requireAdmin();
  await resetSettings(getDb(), email);
  revalidatePath("/", "layout");
  return { reset: true };
}

export type AccountFormState = { error?: string; saved?: boolean; value?: string };

export async function saveRiseupAccountAction(_prev: AccountFormState, formData: FormData): Promise<AccountFormState> {
  const email = await requireAdmin();
  const value = String(formData.get("account") ?? "");
  const result = await saveRiseupOwner(getDb(), value, email);
  if (!result.ok) return { error: result.error, value };
  revalidatePath("/", "layout");
  return { saved: true, value: result.owner };
}

export type CardOwnersState = { saved?: boolean };

/** Admin only: who owns each card/account, so its bank items default to the right payer. */
export async function saveCardOwnersAction(_prev: CardOwnersState, formData: FormData): Promise<CardOwnersState> {
  await requireAdmin();
  const db = getDb();
  const choices = (await listAccountRows(db)).map(({ account }, i) => ({
    account,
    paidBy: String(formData.get(`owner-${i}`) ?? ""),
  }));
  await saveAccountPayers(db, choices, (await loadPeople(db)).map((p) => p.email));
  revalidatePath("/", "layout");
  return { saved: true };
}

export type NameFormState = { error?: string; saved?: boolean; value?: string };

/** Admin only: set the name shown in the app for one person. */
export async function saveDisplayNameAction(_prev: NameFormState, formData: FormData): Promise<NameFormState> {
  const actor = await requireAdmin();
  const value = String(formData.get("displayName") ?? "");
  const result = await saveDisplayName(getDb(), String(formData.get("email") ?? ""), value, actor);
  if (!result.ok) return { error: result.error, value };
  revalidatePath("/", "layout");
  return { saved: true, value: result.name };
}

/** Save which home screen buttons the signed-in person hides (the whole list). */
export async function saveHomeHiddenAction(keys: string[]): Promise<void> {
  const email = await requireAdmin();
  await saveHiddenActions(getDb(), email, keys);
  revalidatePath("/");
  revalidatePath("/settings");
}

export async function syncNowAction(): Promise<{ text: string; href: string }> {
  await requireAdmin();
  const outcome = syncOutcome(await runSync(getDb(), process.env, undefined, new Date(), true), "/settings/riseup");
  revalidatePath("/", "layout");
  return outcome;
}
