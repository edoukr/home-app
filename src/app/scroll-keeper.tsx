"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { rememberScroll, takeRestore } from "@/lib/scroll-memory";

/** On a list page: keeps the scroll position, and puts it back after a save that returns here. */
export function ScrollKeeper() {
  const pathname = usePathname();
  useEffect(() => {
    const y = takeRestore(sessionStorage, pathname);
    let tries = 0;
    let frame = 0;
    const restore = () => {
      window.scrollTo(0, y);
      // The list may still be growing to full height: try for a few frames.
      if (Math.abs(window.scrollY - y) > 2 && ++tries < 20) frame = requestAnimationFrame(restore);
    };
    if (y) frame = requestAnimationFrame(restore);
    const onScroll = () => rememberScroll(sessionStorage, pathname, window.scrollY);
    // Start remembering only after the restore, so a skeleton's 0 never overwrites it.
    const start = setTimeout(() => window.addEventListener("scroll", onScroll, { passive: true }), y ? 400 : 0);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(start);
      window.removeEventListener("scroll", onScroll);
    };
  }, [pathname]);
  return null;
}
