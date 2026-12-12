"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Reloads the page data every 30 seconds while the page is open, so "ready" shows by itself. */
export function Refresh() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}
