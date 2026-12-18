"use client";

import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/**
 * Drop one-time params (?moved=…&undo=…) from the URL once. Goes through the Next router, not
 * `history.replaceState`: otherwise the router keeps the old URL and the next `refresh()` from a
 * server action writes the params back (and a reload shows the toast again).
 */
export function useCleanUrl(keys: readonly string[]) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const query = search.toString();
  useEffect(() => {
    const next = new URLSearchParams(query);
    let changed = false;
    for (const key of keys) {
      if (next.has(key)) {
        next.delete(key);
        changed = true;
      }
    }
    if (!changed) return;
    const rest = next.toString();
    router.replace(rest ? `${pathname}?${rest}` : pathname, { scroll: false });
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
