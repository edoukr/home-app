"use client";

import Link from "next/link";
import { useState } from "react";
import { roomSettings, type SettingsRoomKey } from "@/lib/room-settings";
import type { Paint } from "@/lib/route-look";
import { Sheet } from "./sheet";

/**
 * The room's band: its name only, and a 44px "⋯" at the inline-end that opens the room's settings
 * sheet. `children` sit under the name (the office month picker). `meta` is a small line beside the name.
 * A room whose settings need live state (smart home) passes `onMore` and opens its own sheet.
 */
export function RoomBand({
  room,
  paint,
  title,
  meta,
  extra,
  onMore,
  riseup,
  children,
}: {
  room: SettingsRoomKey;
  paint: Paint;
  title: string;
  meta?: React.ReactNode;
  /** Shown first in the settings sheet (the kitchen's "לפי קטגוריה / לפי חנות"). */
  extra?: React.ReactNode;
  onMore?: () => void;
  /** Office only: whether RiseUp is set up (the bank inbox row needs it). Default true. */
  riseup?: boolean;
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const sheet = roomSettings(room, { riseup });
  return (
    <header className="room-header" data-paint={paint}>
      <h1>{title}</h1>
      {meta && <small className="room-meta">{meta}</small>}
      <button type="button" className="room-more" aria-label="הגדרות החדר" aria-haspopup="dialog" onClick={() => (onMore ? onMore() : setOpen(true))} data-testid="room-more">
        ⋯
      </button>
      {children}
      {open && (
        <Sheet title={sheet.title} onClose={() => setOpen(false)}>
          {extra}
          {sheet.groups.map((g) => (
            <section key={g.title} className="sheet-group" aria-label={g.title}>
              <h3>{g.title}</h3>
              <ul>
                {g.rows.map((r) => (
                  <li key={r.name}>
                    <Link href={r.href} className="sheet-row">
                      <span>
                        {r.name}
                        {r.line && <small>{r.line}</small>}
                      </span>
                      <span aria-hidden="true">←</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </Sheet>
      )}
    </header>
  );
}
