/**
 * Pure layout checks. The e2e helper (e2e/layout.ts) collects boxes from a real page
 * and passes them here, so the rules are unit tested without a browser.
 */

export type LayoutBox = {
  /** Unique within one snapshot. */
  id: number;
  /** Ids of every ancestor element that is also in the snapshot. */
  ancestors: number[];
  /** "text" for a heading, p, label, span...; "control" for a button, link or input. */
  kind: "text" | "control";
  /** Short CSS-like selector for the message. */
  selector: string;
  /** Visible text (trimmed), for the message. */
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type ClipItem = {
  selector: string;
  text: string;
  scrollWidth: number;
  clientWidth: number;
  /** Computed `text-overflow` is ellipsis: the cut is on purpose. */
  ellipsis: boolean;
};

/** An element that reaches past the viewport's side, so the page scrolls sideways. */
export type WideItem = {
  selector: string;
  text: string;
  /** Viewport x of the element's left and right edges. */
  left: number;
  right: number;
};

export type LayoutSnapshot = {
  scrollWidth: number;
  clientWidth: number;
  boxes: LayoutBox[];
  clipped: ClipItem[];
  /** The innermost elements that stick out past a side of the viewport. */
  wide?: WideItem[];
};

/** Overlaps thinner than this (px) are rounding noise or borders touching. */
const TOLERANCE = 2;
const MAX_TEXT = 40;

function describe(b: { selector: string; text: string }): string {
  const text = b.text.length > MAX_TEXT ? b.text.slice(0, MAX_TEXT) + "…" : b.text;
  return `${b.selector} "${text}"`;
}

function overlapSize(a: LayoutBox, b: LayoutBox): { w: number; h: number } {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return { w, h };
}

/** Pairs that overlap: text vs control, or control vs control. Nested elements are ignored. */
export function findOverlaps(boxes: LayoutBox[]): string[] {
  const problems: string[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.kind === "text" && b.kind === "text") continue;
      if (a.ancestors.includes(b.id) || b.ancestors.includes(a.id)) continue;
      const { w, h } = overlapSize(a, b);
      if (w > TOLERANCE && h > TOLERANCE) {
        problems.push(`overlap: ${describe(a)} and ${describe(b)} (${Math.round(w)}x${Math.round(h)}px)`);
      }
    }
  }
  return problems;
}

/** Most elements named in a sideways-scroll message. */
const WIDE_SHOWN = 3;

export function findSidewaysScroll(s: Pick<LayoutSnapshot, "scrollWidth" | "clientWidth" | "wide">): string[] {
  if (s.scrollWidth <= s.clientWidth) return [];
  const culprits = (s.wide ?? [])
    .slice(0, WIDE_SHOWN)
    .map((w) => `${describe(w)} spans x ${Math.round(w.left)}..${Math.round(w.right)}`);
  const why = culprits.length > 0 ? ` (sticks out: ${culprits.join("; ")})` : "";
  return [`sideways scroll: page is ${s.scrollWidth}px wide in a ${s.clientWidth}px viewport${why}`];
}

export function findClipped(items: ClipItem[]): string[] {
  return items
    .filter((c) => !c.ellipsis && c.scrollWidth > c.clientWidth)
    .map((c) => `clipped text: ${describe(c)} is ${c.scrollWidth}px wide in ${c.clientWidth}px`);
}

/** All layout problems in a snapshot; empty when the layout is fine. */
export function findLayoutProblems(s: LayoutSnapshot): string[] {
  return [...findSidewaysScroll(s), ...findOverlaps(s.boxes), ...findClipped(s.clipped)];
}
