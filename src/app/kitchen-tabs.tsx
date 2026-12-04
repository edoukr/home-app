"use client";

import { useRouter } from "next/navigation";
import { KITCHEN_TABS, type KitchenTab } from "@/lib/kitchen-tabs";
import { withFrom } from "@/lib/nav";

/** Tabs at the top of the kitchen, under the band. Pressed buttons, 48px tall. */
export function KitchenTabs({ current }: { current: KitchenTab }) {
  const router = useRouter();
  return (
    <div className="room-tabs" role="group" aria-label="מטבח">
      {KITCHEN_TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          className="room-tab"
          aria-pressed={t.key === current}
          onClick={() => {
            // Tabs are siblings: switching replaces the page, so back goes home, not to the other tab.
            if (t.key !== current) router.replace(t.key === "inventory" ? t.href : withFrom(t.href, "/"));
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
