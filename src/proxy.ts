import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { isPublicPath } from "@/lib/public-paths";
import { loginPath } from "@/lib/login-redirect";
import { appOrigin } from "@/lib/app-origin";
import { isBackgroundRequest, stripSessionCookies } from "@/lib/session-refresh";

const guard = auth((req) => {
  if (!req.auth && !isPublicPath(req.nextUrl.pathname)) {
    return NextResponse.redirect(new URL(loginPath(req.nextUrl.pathname, req.nextUrl.search), appOrigin(req.nextUrl.origin)));
  }
});

type Guard = (req: NextRequest, evt: NextFetchEvent) => Promise<Response | undefined>;

export default async function proxy(req: NextRequest, evt: NextFetchEvent) {
  const res = await (guard as unknown as Guard)(req, evt);
  if (res && isBackgroundRequest(req.nextUrl.pathname, req.headers)) return stripSessionCookies(res);
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg|sw.js|apple-icon.png|icons/|manifest.webmanifest).*)"],
};
