"use client";

import Link from "next/link";
import { useState, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { NAV_TABS, activeTab } from "@/lib/nav";
import { TabIcon } from "./bottom-nav-icons";

/**
 * Fixed bar at the bottom of every signed-in page: home and the 4 rooms, one tap away. Icons only.
 * A tapped tab lights up at once (before its page arrives), and a mark in the room's paint slides
 * along the wall to it.
 */
export function BottomNav() {
  const pathname = usePathname();
  // The tab tapped on this page. It counts only while we are still on that page.
  const [tapped, setTapped] = useState<{ href: string; on: string } | null>(null);
  const current = tapped && tapped.on === pathname ? tapped.href : activeTab(pathname);
  const index = NAV_TABS.findIndex((t) => t.href === current);
  return (
    <nav className="bottom-nav" aria-label="חדרים">
      {NAV_TABS.map((t) => {
        const active = t.href === current;
        return (
          <Link
            key={t.href}
            href={t.href}
            // Home in full (data too): it opens with its numbers, not an empty floor plan.
            // The rooms keep the light prefetch (their loading band), to keep the server free.
            prefetch={t.href === "/" ? true : undefined}
            aria-current={active ? "page" : undefined}
            data-active={active ? "true" : "false"}
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey) setTapped({ href: t.href, on: pathname });
            }}
          >
            <TabIcon href={t.href} filled={active} />
            <span>{t.label}</span>
          </Link>
        );
      })}
      {/* Always there (hidden off the rooms), so it slides from the last tab instead of popping in. */}
      <span
        className="bottom-nav-mark"
        data-tab={index >= 0 ? NAV_TABS[index].href : "none"}
        style={{ "--i": Math.max(index, 0) } as CSSProperties}
        aria-hidden="true"
      />
    </nav>
  );
}
