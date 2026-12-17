"use client";

import Link from "next/link";
import { useState } from "react";
import type { DayData } from "@/lib/chores";

/** The URL of a day. Today has no query, so the plain page stays the plain page. */
export function dayHref(date: string, today: string): string {
  return date === today ? "/chores" : `/chores?day=${date}`;
}

/**
 * Closed by default: one "שבוע ▾" button. Open: one small row of 7 days (Sunday to Saturday), with
 * small arrows to the week before and after at its ends. No done dots, no range bar.
 */
export function WeekStrip({ data, today }: { data: Pick<DayData, "strip" | "prevWeek" | "nextWeek">; today: string }) {
  const [open, setOpen] = useState(false);
  return (
    <nav className="week-strip" aria-label="שבוע" data-testid="week-strip">
      <button type="button" className="week-toggle" aria-expanded={open} onClick={() => setOpen(!open)} data-testid="week-toggle">
        שבוע {open ? "▴" : "▾"}
      </button>
      {open && (
        <div className="week-row">
          <Link href={dayHref(data.prevWeek, today)} prefetch={false} className="week-arrow" aria-label="שבוע קודם" data-testid="week-prev">
            →
          </Link>
          <ol className="week-days">
            {data.strip.map((d) => (
              <li key={d.date}>
                <Link
                  href={dayHref(d.date, today)}
                  prefetch={false}
                  className="week-day"
                  data-today={d.today}
                  data-selected={d.selected}
                  aria-current={d.selected ? "date" : undefined}
                  aria-label={`${d.label} ${d.num}`}
                >
                  <small>{d.label}</small>
                  <span className="week-num">{d.num}</span>
                </Link>
              </li>
            ))}
          </ol>
          <Link href={dayHref(data.nextWeek, today)} prefetch={false} className="week-arrow" aria-label="שבוע הבא" data-testid="week-next">
            ←
          </Link>
        </div>
      )}
    </nav>
  );
}
