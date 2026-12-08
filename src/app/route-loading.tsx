"use client";

import { usePathname } from "next/navigation";
import { routeLook } from "@/lib/route-look";
import { KITCHEN_TABS } from "@/lib/kitchen-tabs";
import { FloorPlan } from "./floor-plan";
import { KitchenTabs } from "./kitchen-tabs";

/**
 * Shown the moment a screen is tapped, while the server prepares it: the band in the room's paint
 * and quiet blank rows (see `routeLook`). Home shows the floor plan at once, its doors already work.
 */
export function RouteLoading() {
  const pathname = usePathname();
  const look = routeLook(pathname);
  // The kitchen keeps its tabs in place while the next tab loads.
  const kitchenTab = KITCHEN_TABS.find((t) => t.href === pathname)?.key;
  if (look.kind === "home") {
    return (
      <main aria-busy="true" data-testid="route-loading">
        <div className="loading-line loading-greeting" aria-hidden="true" />
        <div className="loading-line" aria-hidden="true" />
        <div className="loading-gap" aria-hidden="true" />
        <FloorPlan />
      </main>
    );
  }
  return (
    <main aria-busy="true" data-testid="route-loading">
      {look.back && <div className="back" aria-hidden="true" />}
      {look.paint && <header className="room-header loading-band" data-paint={look.paint} aria-hidden="true" />}
      {kitchenTab && <KitchenTabs current={kitchenTab} />}
      <ul className="loading-rows" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="loading-row" />
        ))}
      </ul>
    </main>
  );
}
