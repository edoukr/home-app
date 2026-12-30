"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

/** Drops the cached pages once, so the list the person goes back to is fresh. */
export function RefreshOnMount() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return null;
}
