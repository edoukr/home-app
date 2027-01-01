import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "@/auth";
import { isPublicPath } from "@/lib/public-paths";
import { appOrigin } from "@/lib/app-origin";
import { isActionRequest } from "@/lib/action-failure";
import { isBackgroundRequest, stripSessionCookies } from "@/lib/session-refresh";

const guard = auth((req) => {
  if (!req.auth && !isPublicPath(req.nextUrl.pathname)) {
    // A form's server action can't follow a redirect to /login: answer it so the form can say so.
    if (isActionRequest(req.method, req.headers)) return new NextResponse("signed out", { status: 401 });
    return NextResponse.redirect(new URL("/login", appOrigin(req.nextUrl.origin)));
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
