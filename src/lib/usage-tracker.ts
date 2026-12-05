import type { UsageEvent } from "@/lib/usage-events";

/** Events sent together. */
export const BATCH_SIZE = 10;
/** A page change this soon after a back press counts as the back. */
export const BACK_WINDOW_MS = 3000;

export type Tracker = {
  /** The user is now on this path (with `day` / `period` if present). Same path twice is ignored. */
  view(path: string): void;
  /** A button or link was tapped. */
  tap(name: string, href: string): void;
  /** Back was pressed (popstate or a back link). The next page change is recorded as a back. */
  markBack(): void;
  /** Send what is queued. */
  flush(): void;
};

/** Collects usage events and hands them over in batches. Holds no input values, only names and paths. */
export function createTracker(send: (events: UsageEvent[]) => void, now: () => number): Tracker {
  let queue: UsageEvent[] = [];
  let current = "";
  let enteredAt = 0;
  let backAt: number | undefined;

  const flush = () => {
    if (queue.length === 0) return;
    const events = queue;
    queue = [];
    send(events);
  };
  const push = (event: UsageEvent) => {
    queue.push(event);
    if (queue.length >= BATCH_SIZE) flush();
  };

  return {
    view(path) {
      if (path === current) return;
      const t = now();
      if (current && backAt !== undefined && t - backAt <= BACK_WINDOW_MS) {
        push({ t: "back", from: current, to: path, after: Math.max(0, backAt - enteredAt), at: t });
      }
      backAt = undefined;
      push({ t: "view", path, from: current, at: t });
      current = path;
      enteredAt = t;
    },
    tap(name, href) {
      push({ t: "tap", name, href, at: now() });
    },
    markBack() {
      backAt = now();
    },
    flush,
  };
}
