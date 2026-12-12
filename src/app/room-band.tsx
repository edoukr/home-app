"use client";

import Link from "next/link";
import { useState } from "react";
import { roomSettings, type SettingsRoomKey } from "@/lib/room-settings";
import type { Paint } from "@/lib/route-look";
import { Sheet } from "./sheet";

/**
 * The room's band: its name only, and a 44px "⋯" at the inline-end that opens the room's settings
 * sheet. `children` sit under the name (the office month picker).
 */
export function RoomBand({ room, paint, title, children }: { room: SettingsRoomKey; paint: Paint; title: string; children?: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const sheet = roomSettings(room);
  return (
    <header className="room-header" data-paint={paint}>
      <h1>{title}</h1>
      <button type="button" className="room-more" aria-label="הגדרות החדר" aria-haspopup="dialog" onClick={() => setOpen(true)} data-testid="room-more">
        ⋯
      </button>
      {children}
      {open && (
        <Sheet title={sheet.title} onClose={() => setOpen(false)}>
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
