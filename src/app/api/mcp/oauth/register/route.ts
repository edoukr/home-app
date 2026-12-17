import { getDb } from "@/lib/db";
import { registerClient } from "@/lib/mcp-oauth";
import { parseBody } from "@/lib/mcp-server";

export async function POST(req: Request) {
  const result = await registerClient(getDb(), parseBody(await req.text()));
  if (!result.ok) return Response.json({ error: result.error, error_description: result.description }, { status: result.status });
  return Response.json(result.client, { status: 201 });
}
