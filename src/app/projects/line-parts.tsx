import { LINE_SEPARATOR } from "@/lib/projects";

const SEP = LINE_SEPARATOR.trim();

/**
 * The parts of a project line (card or page), joined by " · ". Each part stays on one line,
 * and the separator sticks to the end of its part, so a line never starts or ends with a lone "·".
 * Parts that start with "הבא:" may break inside. `amounts` keeps each ₪ amount in its own <bdi>.
 */
export function LineParts({ parts, amounts = false }: { parts: string[]; amounts?: boolean }) {
  return (
    <>
      {parts.map((part, i) => (
        <span key={i} data-testid="line-part" style={part.startsWith("הבא:") ? undefined : { whiteSpace: "nowrap" }}>
          {amounts ? part.split(/(₪[\d,.]+)/).map((x, j) => (j % 2 === 1 ? <bdi key={j}>{x}</bdi> : x)) : <bdi>{part}</bdi>}
          {i < parts.length - 1 ? ` ${SEP} ` : ""}
        </span>
      ))}
    </>
  );
}
