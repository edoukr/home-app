"use client";

import { usePathname } from "next/navigation";
import { routeLook } from "@/lib/route-look";
import { ROOMS, tabAt, type RoomKey, type RoomTabKey } from "@/lib/room-tabs";
import { FloorPlan } from "./floor-plan";
import { RoomTabs } from "./room-tabs";

/**
 * Shown the moment a screen is tapped, while the server prepares it: the band in the room's paint
 * and quiet blank rows (see `routeLook`). Home shows the floor plan at once, its doors already work.
 */
export function RouteLoading({ testId = "route-loading" }: { testId?: string }) {
  const pathname = usePathname();
  const look = routeLook(pathname);
  // A room keeps its tabs in place while the next tab loads.
  const tab = tabAt(pathname);
  if (look.kind === "home") {
    return (
      <main aria-busy="true" data-testid={testId}>
        <div className="loading-line loading-greeting" aria-hidden="true" />
        <div className="loading-line" aria-hidden="true" />
        <div className="loading-gap" aria-hidden="true" />
        <FloorPlan />
      </main>
    );
  }
  return (
    <main aria-busy="true" data-testid={testId}>
      {look.back && <div className="back" aria-hidden="true" />}
      {look.paint && (
        <header className="room-header loading-band" data-paint={look.paint} aria-hidden="true">
          {/* On a tab page the room name is already known: the band looks done, only the rows wait. */}
          {tab && <h1>{ROOMS[tab.room].title}</h1>}
        </header>
      )}
      {tab && <RoomTabs room={tab.room} current={tab.tab as RoomTabKey<RoomKey>} />}
      <ul className="loading-rows" aria-hidden="true">
        {[0, 1, 2, 3, 4].map((i) => (
          <li key={i} className="loading-row" />
        ))}
      </ul>
    </main>
  );
}
