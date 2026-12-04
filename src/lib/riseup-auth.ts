import { isAllowedEmail } from "@/lib/allowlist";

type Env = Record<string, string | undefined>;
type FetchLike = (url: string) => Promise<Response>;

export const TOKENINFO_URL = "https://oauth2.googleapis.com/tokeninfo";
/** The Cloud Scheduler service account from infra/riseup.tf. */
export const DEFAULT_SYNC_ACCOUNT = "riseup-sync@home-management-516617.iam.gserviceaccount.com";

export type SyncCaller = { session?: string | null; authorization?: string | null };

/** The Google ID token sent by Cloud Scheduler: right audience, right service account. */
export async function isSchedulerToken(
  authorization: string | null | undefined,
  env: Env = process.env,
  fetchFn: FetchLike = fetch,
  now: Date = new Date(),
): Promise<boolean> {
  const token = /^Bearer\s+(\S+)$/i.exec(authorization ?? "")?.[1];
  const audience = env.RISEUP_SYNC_AUDIENCE ?? (env.AUTH_URL ? new URL(env.AUTH_URL).origin : "");
  if (!token || !audience) return false;
  try {
    // Google checks the signature and expiry for us.
    const res = await fetchFn(`${TOKENINFO_URL}?id_token=${encodeURIComponent(token)}`);
    if (!res.ok) return false;
    const info = (await res.json()) as Record<string, unknown>;
    const expires = Number(info.exp) * 1000;
    return (
      info.aud === audience &&
      info.email === (env.RISEUP_SYNC_ACCOUNT ?? DEFAULT_SYNC_ACCOUNT) &&
      String(info.email_verified) === "true" &&
      expires > now.getTime()
    );
  } catch {
    return false;
  }
}

/** Allowed: a signed-in user on the allowlist, or the scheduler's ID token. */
export async function canSync(
  caller: SyncCaller,
  env: Env = process.env,
  fetchFn: FetchLike = fetch,
  now: Date = new Date(),
): Promise<boolean> {
  if (isAllowedEmail(caller.session, env.ALLOWED_EMAILS)) return true;
  return isSchedulerToken(caller.authorization, env, fetchFn, now);
}
