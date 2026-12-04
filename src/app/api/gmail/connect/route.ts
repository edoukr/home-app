import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { appOrigin } from "@/lib/app-origin";
import { COOKIE, returnUrl, startConnect } from "@/lib/gmail-oauth";
import { safeFrom } from "@/lib/nav";

// Needs a session (the proxy sends everyone else to /login).
export async function GET(request: Request) {
  const origin = appOrigin(new URL(request.url).origin);
  const from = safeFrom(new URL(request.url).searchParams.get("from"));
  const start = startConnect((await auth())?.user?.email, origin, process.env, new Date(), from);
  if (!start) return NextResponse.redirect(new URL(returnUrl(from, "failed"), origin));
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
