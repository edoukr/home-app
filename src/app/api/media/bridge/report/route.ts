import { getDb } from "@/lib/db";
import { bridgeReportAnswer } from "@/lib/media";

// Public in the proxy: the home PC calls this with a bearer token, checked in the handler.
export async function POST(request: Request) {
  const raw: unknown = await request.json().catch(() => null);
  const { status, body } = await bridgeReportAnswer(request.headers.get("authorization"), raw, getDb(), Date.now());
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
