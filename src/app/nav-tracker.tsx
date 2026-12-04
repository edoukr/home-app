"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { parseStack, pushPath } from "@/lib/nav";
import { NAV_KEY } from "./back-link";

/** Remembers the pages visited in this tab, so BackLink knows where "back" leads. */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const stack = parseStack(sessionStorage.getItem(NAV_KEY));
    sessionStorage.setItem(NAV_KEY, JSON.stringify(pushPath(stack, pathname)));
  }, [pathname]);
  return null;
}
