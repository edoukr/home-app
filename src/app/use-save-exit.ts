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
        window.addEventListener(
          "popstate",
          () => {
            router.replace(done);
            router.refresh();
          },
          { once: true },
        );
      }
    } else {
      // This page is replaced, so it leaves the trail too: back must not return to a form that is gone.
      sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(stack)));
      router.replace(done);
    }
  }, [done, stale, pathname, router]);
}
