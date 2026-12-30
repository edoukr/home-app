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
export function RoomTabs<R extends RoomKey>({ room, current, resetTo }: { room: R; current: RoomTabKey<R>; resetTo?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [shown, setShown] = useOptimistic<string>(current);
  const [pending, startTransition] = useTransition();
  const { title, paint, tabs } = ROOMS[room];
  // Shell-only prefetch of the other tabs (their loading band), so a tap answers at once.
  useEffect(() => {
    for (const t of tabs as readonly RoomTab[]) if (t.key !== current) router.prefetch(tabTarget(t));
  }, [router, tabs, current]);
  return (
    <div className="room-tabs" role="group" aria-label={title} data-paint={paint} aria-busy={pending || undefined}>
      {(tabs as readonly RoomTab[]).map((t) => (
        <button
          key={t.key}
          type="button"
          className="room-tab"
          aria-pressed={t.key === shown}
          // Shell-only prefetch runs on mount. The data is fetched in full only when a finger
          // touches the tab, not for every tab on every visit (#1132, like the home tab, #707).
          onPointerDown={() => {
            if (t.key !== current) router.prefetch(tabTarget(t), { kind: "full" });
          }}
          onClick={() => {
            // A tap on the pressed tab does nothing, unless `resetTo` says where it goes (a past month back to this month).
            const reset = t.key === shown ? resetTo : undefined;
            if (t.key === shown && !reset) return;
            // Switching replaces the page: drop it from this tab's trail too, so back links see the page before the room.
            sessionStorage.setItem(NAV_KEY, JSON.stringify(popPath(pushPath(parseStack(sessionStorage.getItem(NAV_KEY)), pathname))));
            startTransition(() => {
              setShown(t.key);
              router.replace(reset ?? tabTarget(t));
            });
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
