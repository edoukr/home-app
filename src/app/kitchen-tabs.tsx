"use client";

import { useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KITCHEN_TABS, type KitchenTab } from "@/lib/kitchen-tabs";
import { withFrom } from "@/lib/nav";

/** Tabs at the top of the kitchen, under the band. Pressed buttons, 48px tall. The tapped tab lights up at once. */
export function KitchenTabs({ current }: { current: KitchenTab }) {
  const router = useRouter();
  const [shown, setShown] = useOptimistic(current);
  const [pending, startTransition] = useTransition();
  return (
    <div className="room-tabs" role="group" aria-label="מטבח" aria-busy={pending || undefined}>
      {KITCHEN_TABS.map((t) => (
        <button
          key={t.key}
          type="button"
          className="room-tab"
          aria-pressed={t.key === shown}
          onClick={() => {
            if (t.key === shown) return;
            // Tabs are siblings: switching replaces the page, so back goes home, not to the other tab.
            startTransition(() => {
              setShown(t.key);
              router.replace(t.key === "inventory" ? t.href : withFrom(t.href, "/"));
            });
          }}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
