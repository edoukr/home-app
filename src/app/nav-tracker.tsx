"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { cameFromOutside, parseStack, pushPath } from "@/lib/nav";
import { NAV_KEY } from "./back-link";

// Runs once per document load, before any page reads the stack: a tab that arrives from another
// site keeps the old stack in sessionStorage, but history back would leave the app.
if (typeof window !== "undefined" && cameFromOutside(document.referrer, window.location.origin)) {
  sessionStorage.removeItem(NAV_KEY);
}

/** Remembers the pages visited in this tab, so BackLink knows where "back" leads. */
export function NavTracker() {
  const pathname = usePathname();
  useEffect(() => {
    const stack = parseStack(sessionStorage.getItem(NAV_KEY));
    sessionStorage.setItem(NAV_KEY, JSON.stringify(pushPath(stack, pathname)));
  }, [pathname]);
  return null;
}
