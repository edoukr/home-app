"use server";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { approve, denyUrl, parseAuthorizeRequest } from "@/lib/mcp-oauth";

function fields(form: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of ["client_id", "redirect_uri", "response_type", "code_challenge", "code_challenge_method", "state"]) {
    out[key] = String(form.get(key) ?? "");
  }
  return out;
}

/** "לאשר" or "לא עכשיו" on the consent screen. */
export async function decideAction(form: FormData) {
  const email = (await auth())?.user?.email;
  if (!email) redirect("/login");
  const parsed = await parseAuthorizeRequest(getDb(), fields(form));
  if (!parsed.ok) redirect("/mcp/authorize");
  if (form.get("decision") !== "allow") redirect(denyUrl(parsed.request));
  const url = await approve(getDb(), parsed.request, email, process.env.ALLOWED_EMAILS);
  redirect(url ?? denyUrl(parsed.request));
}
