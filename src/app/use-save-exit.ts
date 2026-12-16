"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { NAV_KEY } from "@/app/back-link";
import { requestRestore } from "@/lib/scroll-memory";
import { parseStack, popPath, previousPath, pushPath, saveExit } from "@/lib/nav";

/**
 * After a successful save (`done` is the target): one step back in history when the
 * target is the page before this form, else replace this form with the target.
 */
export function useSaveExit(done: string | undefined) {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    if (!done) return;
    const stack = pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname);
    if (saveExit(pathname, done, previousPath(stack)) === "back") {
      sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(stack)));
      requestRestore(sessionStorage, previousPath(stack) ?? done);
      router.back();
    } else {
      router.replace(done);
    }
  }, [done, pathname, router]);
}
