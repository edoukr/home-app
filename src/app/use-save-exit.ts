"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NAV_KEY } from "@/app/back-link";
import { parseStack, popPath, previousPath, pushPath, saveExit } from "@/lib/nav";

/**
 * After a successful save or delete (`done` is the target): one step back in history when
 * the target is the page before this one, else replace this page with the target.
 * `stale`: the action did not revalidate (the page itself is gone, so a refresh would show
 * "not found"). After going back, the page is replaced with `done` (it may carry a query
 * to show, e.g. the undo toast), so it loads fresh.
 */
export function useSaveExit(done: string | undefined, stale = false) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!done) return;
    const stack = pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname);
    if (saveExit(pathname, done, previousPath(stack)) === "back") {
      sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(stack)));
      router.back();
      if (stale) {
        // No earlier entry (e.g. an undo replaced it): back does nothing, so go there ourselves.
        // Back may land on an entry with this same URL (the page did not change) or do nothing:
        // if we are not at `done` after a moment, replace.
        window.setTimeout(() => {
          window.removeEventListener("popstate", onPop);
          if (window.location.pathname !== done.split("?")[0]) router.replace(done);
        }, 600);
        const onPop = () => {
          router.replace(done);
          router.refresh();
        };
        window.addEventListener("popstate", onPop, { once: true });
      }
    } else {
      router.replace(done);
    }
  }, [done, stale, pathname, router]);
}
