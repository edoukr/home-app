"use client";

import { useEffect, useOptimistic, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { parseStack, popPath, pushPath } from "@/lib/nav";
import { ROOMS, tabTarget, type RoomKey, type RoomTab, type RoomTabKey } from "@/lib/room-tabs";
import { NAV_KEY } from "./back-link";

/**
 * The room's tabs, under the band. Pressed buttons, 48px tall, the pressed one in the room's paint.
 * The tapped tab lights up at once, before the next page arrives.
 */
export function RoomTabs<R extends RoomKey>({ room, current }: { room: R; current: RoomTabKey<R> }) {
  const router = useRouter();
  const pathname = usePathname();
  const [shown, setShown] = useOptimistic<string>(current);
  const [pending, startTransition] = useTransition();
  const { title, paint, tabs } = ROOMS[room];
  // Fetch the other tabs in full now (data too), so a tap shows the real page at once.
  useEffect(() => {
    for (const t of tabs as readonly RoomTab[]) if (t.key !== current) router.prefetch(tabTarget(t), { kind: "full" });
  }, [router, tabs, current]);
  return (
    <div className="room-tabs" role="group" aria-label={title} data-paint={paint} aria-busy={pending || undefined}>
      {(tabs as readonly RoomTab[]).map((t) => (
        <button
          key={t.key}
          type="button"
          className="room-tab"
          aria-pressed={t.key === shown}
          onClick={() => {
            if (t.key === shown) return;
            // Switching replaces the page: drop it from this tab's trail too, so back links see the page before the room.
            sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname))));
            startTransition(() => {
              setShown(t.key);
              router.replace(tabTarget(t));
            });
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
