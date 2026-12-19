import type { NextRequest } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { authServerMetadata } from "@/lib/mcp-oauth";

// Served at /.well-known/oauth-authorization-server (rewrite in next.config.ts).
export function GET(req: NextRequest) {
  return Response.json(authServerMetadata(appOrigin(req.nextUrl.origin)));
}
