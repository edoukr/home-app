"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { parseRequestInput, requestMedia } from "@/lib/media";
import { tmdbConfig } from "@/lib/tmdb";

/** "לבקש" on a search row. Goes back to the same search, where the row now says "ביקשתם". */
export async function requestAction(form: FormData): Promise<void> {
  const user = (await auth())?.user?.email;
  if (!user) redirect("/login");
  const back = String(form.get("q") ?? "").slice(0, 100);
  const input = parseRequestInput(form);
  let failed = !input;
  if (input) {
    const res = await requestMedia(getDb(), input, { user, now: Date.now(), cfg: tmdbConfig() });
    failed = !res.ok;
  }
  revalidatePath("/media");
  redirect(`/media?q=${encodeURIComponent(back)}${failed ? "&bad=1" : ""}`);
}
