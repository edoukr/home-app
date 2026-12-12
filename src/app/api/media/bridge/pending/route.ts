import { getDb } from "@/lib/db";
import { bridgePendingAnswer } from "@/lib/media";

// Public in the proxy: the home PC calls this with a bearer token, checked in the handler.
export async function GET(request: Request) {
  const { status, body } = await bridgePendingAnswer(request.headers.get("authorization"), getDb(), Date.now());
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}
