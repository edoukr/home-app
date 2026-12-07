import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { canSync } from "@/lib/riseup-auth";
import { syncResponse } from "@/lib/riseup-run";
import { pushSender } from "@/app/push-sender";
import { notifyAfterSync } from "@/lib/notify";
import { runAll } from "@/lib/sync-all";

// Public in the proxy: this route checks the caller itself (user session or scheduler token).
// The scheduler still calls this path. It runs every source and answers with the RiseUp result.
export async function POST(request: Request) {
  const session = (await auth())?.user?.email;
  const allowed = await canSync({ session, authorization: request.headers.get("authorization") });
  if (!allowed) return Response.json({ ok: false }, { status: 401 });
  const all = await runAll(getDb());
  await notifyAfterSync(getDb(), pushSender());
  const { status, body } = syncResponse(all.riseup);
  return Response.json(body, { status });
}
