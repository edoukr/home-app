import type { Db } from "@/lib/db";
import { runGmail, type GmailSummary } from "@/lib/gmail-sync";
import type { FetchFn } from "@/lib/gmail-oauth";
import { runSync } from "@/lib/riseup-run";

type Env = Record<string, string | undefined>;

export type AllResult = { riseup: Awaited<ReturnType<typeof runSync>>; gmail: GmailSummary };

export type Only = "gmail" | undefined;

/** `?source=gmail` runs Gmail alone. Anything else runs every source. */
export const parseOnly = (raw: string | null): Only => (raw === "gmail" ? "gmail" : undefined);

/** Every source: RiseUp first, then Gmail for each connected account. */
export async function runAll(
  db: Db,
  env: Env = process.env,
  fetchFn?: FetchFn,
  now: Date = new Date(),
  manual = false,
  only: Only = undefined,
): Promise<AllResult> {
  const riseup = only === "gmail" ? { ok: false as const, reason: "off" as const } : await runSync(db, env, fetchFn, now, manual);
  const gmail = await runGmail(db, env, fetchFn, now, manual);
  return { riseup, gmail };
}

/** Counts only. 200 when every source is fine or off, else 502. */
export function allResponse(result: AllResult): { status: number; body: Record<string, unknown> } {
  const riseupFine = result.riseup.ok || result.riseup.reason === "off";
  const riseup = result.riseup.ok
    ? { ok: true, fetched: result.riseup.fetched, added: result.riseup.added, updated: result.riseup.updated }
    : { ok: false, reason: result.riseup.reason };
  const ok = riseupFine && result.gmail.ok;
  return { status: ok ? 200 : 502, body: { ok, riseup, gmail: result.gmail } };
}
