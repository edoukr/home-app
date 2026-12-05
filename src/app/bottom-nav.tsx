"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_TABS, activeTab } from "@/lib/nav";
import { TabIcon } from "./bottom-nav-icons";

/** Fixed bar at the bottom of every signed-in page: home and the 4 rooms, one tap away. Icons only. */
export function BottomNav() {
  const current = activeTab(usePathname());
  return (
    <nav className="bottom-nav" aria-label="חדרים">
      {NAV_TABS.map((t) => {
        const active = t.href === current;
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            data-active={active ? "true" : "false"}
          >
            <TabIcon href={t.href} filled={active} />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
