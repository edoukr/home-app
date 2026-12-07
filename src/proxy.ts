import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { isPublicPath } from "@/lib/public-paths";
import { appOrigin } from "@/lib/app-origin";

export default auth((req) => {
  if (!req.auth && !isPublicPath(req.nextUrl.pathname)) {
    return NextResponse.redirect(new URL("/login", appOrigin(req.nextUrl.origin)));
  }
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|icon.svg|sw.js|apple-icon.png|icons/|manifest.webmanifest).*)"],
};
