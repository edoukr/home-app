"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { NAV_TABS, activeTab } from "@/lib/nav";

/** Fixed bar at the bottom of every signed-in page: home and the 4 rooms, one tap away. */
export function BottomNav() {
  const current = activeTab(usePathname());
  return (
    <nav className="bottom-nav" aria-label="חדרים">
      {NAV_TABS.map((t) => (
        <Link key={t.href} href={t.href} aria-current={t.href === current ? "page" : undefined}>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
