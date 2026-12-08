"use server";

import { auth } from "@/auth";
import { runSmartHome, type SmartHomeResult } from "@/lib/smart-home";

/** One tap on the page: send it to Home Assistant and return the house as it is now. */
export async function smartHomeAction(command: unknown): Promise<SmartHomeResult> {
  if (!(await auth())?.user) return { ok: false, reason: "session" };
  return runSmartHome(command);
}
