import { getDb } from "@/lib/db";
import { isSchedulerToken } from "@/lib/riseup-auth";
import { runTick } from "@/lib/cron-tick";

// Public in the proxy: only Cloud Scheduler's ID token is accepted (no user session).
export async function POST(request: Request) {
  if (!(await isSchedulerToken(request.headers.get("authorization")))) {
    return Response.json({ ok: false }, { status: 401 });
  }
  const result = await runTick(getDb());
  return Response.json({ ok: result.queue === "ok" && result.failed.length === 0, ...result });
}
