"use server";

import { requireAdmin } from "@/app/settings/require-admin";
import { getDb } from "@/lib/db";
import { SHEET_RUN_TEXT, writeUsageSheetNow } from "@/lib/usage-sheet";

/** Write the nightly usage sheet now. Returns the line the button shows. */
export async function usageSheetNowAction(): Promise<string> {
  await requireAdmin();
  return SHEET_RUN_TEXT[await writeUsageSheetNow(getDb())];
}
