import { Fragment } from "react";
import Link from "next/link";
import { withFrom } from "@/lib/nav";
import { SECTIONS } from "@/lib/sections";

/**
 * The home screen: the house as a floor plan, 4 rooms. Each room is prefetched in full (data too),
 * so a tap opens the real room at once, not its loading screen.
 */
export function FloorPlan({
  painted = true,
  info,
  meal,
}: {
  painted?: boolean;
  info?: Record<string, string>;
  /** The next meal: a line in the kitchen tile that opens the meal. */
  meal?: { text: string; href: string };
}) {
  return (
    <nav className="plan" data-painted={painted} aria-label="Rooms" aria-hidden={!painted || undefined}>
      {SECTIONS.map((s) => {
        const inside = (
          <>
            <span className="room-title">{s.title}</span>
            <span className="room-holds">
              {/* The "·" ends the previous word, so a wrapped line never starts with it (#1730). */}
              {s.holds.split(" · ").map((part, i, all) => (
                // The space sits outside the nowrap span: it is the only place a line can break.
                <Fragment key={part}>
                  <span className="room-hold">{i < all.length - 1 ? `${part} ·` : part}</span>{" "}
                </Fragment>
              ))}
            </span>
            {info?.[s.slug] && <span className="room-live">{info[s.slug]}</span>}
          </>
        );
        // A tile with a meal holds two links (a link cannot sit inside a link).
        if (painted && meal && s.slug === "kitchen") {
          return (
            <div key={s.slug} className={`room room-${s.slug}`} data-paint={s.paint} data-testid="room-kitchen">
              <Link href={s.href} className="room-main" prefetch>{inside}</Link>
              <Link href={withFrom(meal.href, "/")} className="room-meal" data-testid="home-meal" prefetch={false}>
                {meal.text}
              </Link>
              <span className="door" aria-hidden />
            </div>
          );
        }
        return painted ? (
          <Link key={s.slug} href={s.href} className={`room room-${s.slug}`} data-paint={s.paint} prefetch>
            {inside}
            <span className="door" aria-hidden />
          </Link>
        ) : (
          <div key={s.slug} className={`room room-${s.slug}`}>
            <span className="room-name">{s.title}</span>
            <span className="door" />
          </div>
        );
      })}
      <span className="front-door" aria-hidden />
    </nav>
  );
}
