import Link from "next/link";
import { weekRangeText, type DayData } from "@/lib/chores";

/** The URL of a day. Today has no query, so the plain page stays the plain page. */
export function dayHref(date: string, today: string): string {
  return date === today ? "/chores" : `/chores?day=${date}`;
}

/** Arrows to the week before (start side) and after (end side), then Sunday to Saturday. */
export function WeekStrip({ data, today }: { data: DayData; today: string }) {
  return (
    <nav className="week-strip" aria-label="שבוע" data-testid="week-strip">
      <div className="week-bar">
        <Link href={dayHref(data.prevWeek, today)} prefetch={false} className="week-arrow" aria-label="שבוע קודם" data-testid="week-prev">
          →
        </Link>
        <span className="week-range" data-testid="week-range">{weekRangeText(data.strip)}</span>
        <Link href={dayHref(data.nextWeek, today)} prefetch={false} className="week-arrow" aria-label="שבוע הבא" data-testid="week-next">
          ←
        </Link>
      </div>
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
              aria-label={`${d.label} ${d.num}${d.done ? ", נעשו מטלות" : ""}`}
            >
              <small>{d.label}</small>
              <span className="week-num">{d.num}</span>
              <i className="week-dot" data-done={d.done} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
