import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { createLimiter, ingest } from "@/lib/web-metrics";

const limiter = createLimiter();

// Behind the proxy (signed-in only). Beacons carry the session cookie.
export async function POST(request: Request) {
  const email = (await auth())?.user?.email;
  const status = await ingest(getDb(), email, await request.text(), limiter);
  return new Response(null, { status });
}
