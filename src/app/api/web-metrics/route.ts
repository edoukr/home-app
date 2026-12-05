import { auth } from "@/auth";
import { getDb } from "@/lib/db";
import { createLimiter, ingest } from "@/lib/web-metrics";

// e2e shares one user across many tests, so it raises the limit.
const limiter = createLimiter(Number(process.env.WEB_METRICS_RATE_LIMIT) || undefined);

// Behind the proxy (signed-in only). Beacons carry the session cookie.
export async function POST(request: Request) {
  const email = (await auth())?.user?.email;
  const status = await ingest(getDb(), email, await request.text(), limiter);
  return new Response(null, { status });
}
