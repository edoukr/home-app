import { getChore } from "@/lib/chores";
import type { getDb } from "@/lib/db";

export type Saved = { id: string; name: string; restored?: boolean } | null;

/** The chore named by `?saved=<id>`, or null when missing, odd or gone. */
export async function loadSaved(db: ReturnType<typeof getDb>, raw: unknown, restored?: unknown): Promise<Saved> {
  const id = typeof raw === "string" ? raw : "";
  if (!id) return null;
  const chore = await getChore(db, id);
  return chore ? { id, name: chore.name, restored: restored === "1" } : null;
}
