import type { Tone } from "@/lib/chores";

/** Thin freshness bar: sage, ochre or rose. Decoration for the eye, the words say the rest. */
export function ChoreBar({ tone, fill }: { tone: Tone; fill: number }) {
  return (
    <span className="chore-bar" data-tone={tone} aria-hidden="true">
      <span style={{ inlineSize: `${fill}%` }} />
    </span>
  );
}
