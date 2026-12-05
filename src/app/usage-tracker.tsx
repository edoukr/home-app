"use client";

import { useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { createTracker } from "@/lib/usage-tracker";
import type { UsageEvent } from "@/lib/usage-events";

const ENDPOINT = "/api/web-metrics";

function send(events: UsageEvent[]) {
  const body = JSON.stringify({ events });
  try {
    if (!navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) {
      void fetch(ENDPOINT, { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {
    // Tracking must never break the page.
  }
}

const tracker = createTracker(send, () => Date.now());

/** Call when the user presses a back link. The next page change is counted as a back. */
export function markBack() {
  tracker.markBack();
}

/** Records page views, taps and back presses. Only paths and the visible names of buttons and links. */
export function UsageTracker() {
  const pathname = usePathname();
  const search = useSearchParams().toString();

  useEffect(() => {
    tracker.view(search ? `${pathname}?${search}` : pathname);
  }, [pathname, search]);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const target = e.target instanceof Element ? e.target : null;
      const el = target?.closest("button, a, [role=button]");
      if (!el) return;
      const name = el.getAttribute("aria-label") ?? el.textContent ?? "";
      const href = el instanceof HTMLAnchorElement ? el.getAttribute("href") ?? "" : "";
      tracker.tap(name, href);
    };
    const onPop = () => tracker.markBack();
    const onHide = () => {
      if (document.visibilityState === "hidden") tracker.flush();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop);
    window.addEventListener("pagehide", tracker.flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop);
      window.removeEventListener("pagehide", tracker.flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, []);
  return null;
}
