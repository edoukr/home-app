"use server";

import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { runSmartHome, type SmartHomeResult } from "@/lib/smart-home";
import { runScene } from "@/lib/smart-home-scenes";

/** One tap on the page: send it to Home Assistant and return the house as it is now. */
export async function smartHomeAction(command: unknown): Promise<SmartHomeResult> {
  if (!(await auth())?.user) return { ok: false, reason: "session" };
  return runSmartHome(command);
}

/** A scene chip: every light gets its state, the scene is remembered as the last one. */
export async function sceneAction(key: unknown): Promise<SmartHomeResult> {
  if (!(await auth())?.user) return { ok: false, reason: "session" };
  return runScene(getDb(), key);
}
