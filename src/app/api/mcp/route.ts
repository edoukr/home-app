import type { NextRequest } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { getDb } from "@/lib/db";
import { verifyAccess, wwwAuthenticate } from "@/lib/mcp-oauth";
import { handleMcp, parseBody } from "@/lib/mcp-server";
import { TOOLS } from "@/lib/mcp-tools";

// Public in the proxy: this route checks its own bearer token.
export async function POST(req: NextRequest) {
  const db = getDb();
  const now = new Date();
  const email = await verifyAccess(db, req.headers.get("authorization"), process.env.ALLOWED_EMAILS, now);
  if (!email) {
    return Response.json(
      { error: "invalid_token" },
      { status: 401, headers: { "WWW-Authenticate": wwwAuthenticate(appOrigin(req.nextUrl.origin)) } },
    );
  }
  const reply = await handleMcp(parseBody(await req.text()), TOOLS, { db, email, now });
  return reply.body === undefined ? new Response(null, { status: reply.status }) : Response.json(reply.body, { status: reply.status });
}

// Stateless server: no event stream and no sessions to close.
export function GET() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}

export const DELETE = GET;
