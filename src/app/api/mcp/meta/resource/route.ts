import type { NextRequest } from "next/server";
import { appOrigin } from "@/lib/app-origin";
import { protectedResourceMetadata } from "@/lib/mcp-oauth";

// Served at /.well-known/oauth-protected-resource (rewrite in next.config.ts).
export function GET(req: NextRequest) {
  return Response.json(protectedResourceMetadata(appOrigin(req.nextUrl.origin)));
}
