import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { appOrigin } from "@/lib/app-origin";
import { COOKIE, startConnect } from "@/lib/gmail-oauth";

// Needs a session (the proxy sends everyone else to /login).
export async function GET(request: Request) {
  const origin = appOrigin(new URL(request.url).origin);
  const start = startConnect((await auth())?.user?.email, origin);
  if (!start) return NextResponse.redirect(new URL("/settings/gmail?msg=failed", origin));
  const res = NextResponse.redirect(start.url);
  res.cookies.set(COOKIE, start.nonce, {
    httpOnly: true,
    sameSite: "lax",
    secure: origin.startsWith("https:"),
    path: "/api/gmail",
    maxAge: 600,
  });
  return res;
}
