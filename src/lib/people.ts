import { logDisplayName } from "@/lib/audit-settings";
import type { Db } from "@/lib/db";
import { DISPLAY_NAME_ERROR, cleanDisplayName, userName, type User } from "@/lib/users";

export type DisplayNameResult = { ok: true; name: string } | { ok: false; error: string };

/** Admin sets the name shown in the app for one known person. Audited. */
export async function saveDisplayName(db: Db, email: string, raw: string, actor = "", now: Date = new Date()): Promise<DisplayNameResult> {
  const name = cleanDisplayName(raw);
  if (!name) return { ok: false, error: DISPLAY_NAME_ERROR };
  const repo = db.repo<User>("users");
  const prev = await repo.get(email);
  if (!prev) return { ok: false, error: "לא מצאנו את האדם הזה" };
  await repo.update(email, { displayName: name });
  await logDisplayName(db, actor, email, userName(prev), name, now);
  return { ok: true, name };
}
