"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";
import { markBack } from "@/app/usage-tracker";
import { backLabel, backTarget, parseStack, previousPath, pushPath } from "@/lib/nav";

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
}: {
  href: string;
  from?: string | null;
  /** Replaces the automatic text (e.g. "ביטול"). */
  label?: string;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const prev = usePrevious(pathname);
  const target = backTarget(pathname, from, prev, href);
  return (
    <Link
      href={from ?? href}
      className={className}
      onClick={(e) => {
        markBack();
        if (!target.useHistory || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        router.back();
      }}
    >
      {label ?? backLabel(target.href)}
    </Link>
  );
}
