import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { canSync } from "@/lib/riseup-auth";
import { pushSender } from "@/app/push-sender";
import { notifyAfterSync } from "@/lib/notify";
import { allResponse, parseOnly, runAll } from "@/lib/sync-all";

// Public in the proxy: this route checks the caller itself (user session or scheduler token).
export async function POST(request: Request) {
  const session = (await auth())?.user?.email;
  const allowed = await canSync({ session, authorization: request.headers.get("authorization") });
  if (!allowed) return Response.json({ ok: false }, { status: 401 });
  const { status, body } = allResponse(await runAll(getDb(), process.env, undefined, new Date(), false, parseOnly(new URL(request.url).searchParams.get("source"))));
  await notifyAfterSync(getDb(), pushSender());
  return Response.json(body, { status });
}
