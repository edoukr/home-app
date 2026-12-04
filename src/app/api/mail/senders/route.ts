import { getDb } from "@/lib/db";
import { allSenders, keyMatches, KEY_HEADER } from "@/lib/mail-ingest";

// Public in the proxy: this route checks X-Ingest-Key itself.
export async function GET(request: Request) {
  if (!keyMatches(request.headers.get(KEY_HEADER))) return Response.json({ ok: false }, { status: 401 });
  return Response.json({ ok: true, senders: await allSenders(getDb()) });
}
