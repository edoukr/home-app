import type { Tone } from "@/lib/chores";

/** Thin freshness bar: full sage when fresh, emptying to a short ochre or rose bar as the chore is due. Not shown for a fixed day. */
export function ChoreBar({ tone, fill, fixed = false }: { tone: Tone; fill: number; fixed?: boolean }) {
  if (fixed) return null;
  return (
    <span className="chore-bar" data-tone={tone} aria-hidden="true">
      <span style={{ inlineSize: `${fill}%` }} />
    </span>
  );
}
