import { getDb } from "@/lib/db";
import { exchangeToken, formFields } from "@/lib/mcp-oauth";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(req: Request) {
  const form = formFields(req.headers.get("content-type"), await req.text());
  const result = await exchangeToken(getDb(), form, process.env.ALLOWED_EMAILS);
  if (!result.ok) return Response.json({ error: result.error, error_description: result.description }, { status: result.status, headers: NO_STORE });
  return Response.json(result.body, { headers: NO_STORE });
}
