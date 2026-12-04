import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { canSync } from "@/lib/riseup-auth";
import { runSync, syncResponse } from "@/lib/riseup-run";

// Public in the proxy: this route checks the caller itself (user session or scheduler token).
export async function POST(request: Request) {
  const session = (await auth())?.user?.email;
  const allowed = await canSync({ session, authorization: request.headers.get("authorization") });
  if (!allowed) return Response.json({ ok: false }, { status: 401 });
  const { status, body } = syncResponse(await runSync(getDb()));
  return Response.json(body, { status });
}
