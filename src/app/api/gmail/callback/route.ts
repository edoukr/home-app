import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { appOrigin } from "@/lib/app-origin";
import { getDb } from "@/lib/db";
import { connectAccount } from "@/lib/gmail-accounts";
import { checkCallback, COOKIE, returnUrl } from "@/lib/gmail-oauth";

// Needs a session. The signed state and the cookie must both match it.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = appOrigin(url.origin);
  const back = (msg: string, from: string | null = null) => {
    const res = NextResponse.redirect(new URL(returnUrl(from, msg), origin));
    res.cookies.delete({ name: COOKIE, path: "/api/gmail" });
    return res;
  };
  const checked = checkCallback({
    email: (await auth())?.user?.email,
    state: url.searchParams.get("state"),
    cookieNonce: request.headers.get("cookie")?.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1],
  });
  const code = url.searchParams.get("code");
  if (!checked) return back("failed");
  if (url.searchParams.get("error") || !code) return back("denied", checked.from);
  return back(await connectAccount(getDb(), checked.email, code, origin), checked.from);
}
