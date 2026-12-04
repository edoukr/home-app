import Link from "next/link";
import { SECTIONS } from "@/lib/sections";

/** The home screen: the house as a floor plan, one room per section. */
export function FloorPlan({ painted = true, info }: { painted?: boolean; info?: Record<string, string> }) {
  return (
    <nav className="plan" data-painted={painted} aria-label="Rooms" aria-hidden={!painted || undefined}>
      {SECTIONS.map((s) =>
        painted ? (
          <Link key={s.slug} href={`/${s.slug}`} className={`room room-${s.slug}`} data-paint={s.paint}>
            <span className="room-title">{s.title}</span>
            {info?.[s.slug] && <span className="room-live">{info[s.slug]}</span>}
            <span className="room-name">{s.room}</span>
            <span className="door" aria-hidden />
          </Link>
        ) : (
          <div key={s.slug} className={`room room-${s.slug}`}>
            <span className="room-name">{s.room}</span>
            <span className="door" />
          </div>
        ),
      )}
      <span className="front-door" aria-hidden />
    </nav>
  );
}
