"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { markBack } from "@/app/usage-tracker";
import { leavesTabByReplace } from "@/lib/room-tabs";
import { backLabel, backTarget, parseStack, popPath, previousPath, pushPath } from "@/lib/nav";

export const NAV_KEY = "nav-stack";

const subscribe = () => () => {};

/** The page before this one in this tab (sessionStorage), null on the server. */
function usePrevious(pathname: string): string | null {
  const raw = useSyncExternalStore(
    subscribe,
    () => sessionStorage.getItem(NAV_KEY) ?? "",
    () => "",
  );
  // The tracker in the layout updates the stack after children render, so apply this page here too.
  return previousPath(pushPath(parseStack(raw || null), pathname));
}

/**
 * "Back" goes to where the user came from.
 * With `from` (a validated same-origin path) it links there.
 * Otherwise, if the previous page in this tab is in the app, it goes back in history.
 * Otherwise it goes to `href`, the screen's default parent.
 * See `backTarget` for when history is used.
 */
export function BackLink({
  href,
  from,
  label,
  className = "back",
  noHistory = false,
}: {
  href: string;
  from?: string | null;
  /** Replaces the automatic text (e.g. "ביטול"). */
  label?: string;
  className?: string;
  /** Always follow the link: history has an extra entry (e.g. after an OAuth round trip). */
  noHistory?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const prev = usePrevious(pathname);
  const target = backTarget(pathname, from, prev, href, noHistory);
  return (
    <Link
      href={from ?? (noHistory ? target.href : href)}
      className={className}
      onClick={(e) => {
        markBack();
        const plain = !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0;
        if (plain && !target.useHistory && !noHistory && leavesTabByReplace(pathname, target.href)) {
          // Tabs replace each other: leaving a tab for its room must not add a history step.
          e.preventDefault();
          sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname))));
          router.replace(target.href);
          return;
        }
        if (!target.useHistory || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        // We are leaving this page: drop it from the stack now, so the next screen's label is right.
        sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname))));
        router.back();
      }}
    >
      {label ?? backLabel(target.href, href)}
    </Link>
  );
}
