import { describe, expect, it, vi } from "vitest";
import { BACK_WINDOW_MS, BATCH_SIZE, createTracker } from "./usage-tracker";
import type { UsageEvent } from "./usage-events";

function setup() {
  const sent: UsageEvent[][] = [];
  let t = 1000;
  const tracker = createTracker((e) => sent.push(e), () => t);
  return { sent, tracker, advance: (ms: number) => (t += ms) };
}

describe("tracker", () => {
  it("records views with the previous path and ignores a repeat", () => {
    const { sent, tracker } = setup();
    tracker.view("/a");
    tracker.view("/a");
    tracker.view("/b?day=2026-12-01");
    tracker.flush();
    expect(sent).toEqual([
      [
        { t: "view", path: "/a", from: "", at: 1000 },
        { t: "view", path: "/b?day=2026-12-01", from: "/a", at: 1000 },
      ],
    ]);
  });

  it("flush with nothing queued sends nothing", () => {
    const { sent, tracker } = setup();
    tracker.flush();
    expect(sent).toEqual([]);
  });

  it("records taps", () => {
    const { sent, tracker, advance } = setup();
    advance(5);
    tracker.tap("שמירה", "/expenses");
    tracker.flush();
    expect(sent[0]).toEqual([{ t: "tap", name: "שמירה", href: "/expenses", at: 1005 }]);
  });

  it("records a back when the page changes right after markBack", () => {
    const { sent, tracker, advance } = setup();
    tracker.view("/a");
    advance(2000);
    tracker.view("/b");
    advance(1500);
    tracker.markBack();
    advance(10);
    tracker.view("/a2");
    tracker.flush();
    expect(sent[0].filter((e) => e.t === "back")).toEqual([{ t: "back", from: "/b", to: "/a2", after: 1500, at: 4510 }]);
  });

  it("does not record a back when the page change comes late, and the mark is used once", () => {
    const { sent, tracker, advance } = setup();
    tracker.view("/a");
    tracker.markBack();
    advance(BACK_WINDOW_MS + 1);
    tracker.view("/b");
    tracker.view("/c");
    tracker.flush();
    expect(sent[0].some((e) => e.t === "back")).toBe(false);
  });

  it("does not record a back before the first view", () => {
    const { sent, tracker } = setup();
    tracker.markBack();
    tracker.view("/a");
    tracker.flush();
    expect(sent[0]).toHaveLength(1);
  });

  it("sends by itself every BATCH_SIZE events", () => {
    const { sent, tracker } = setup();
    for (let i = 0; i < BATCH_SIZE - 1; i++) tracker.tap(`b${i}`, "");
    expect(sent).toHaveLength(0);
    tracker.tap("last", "");
    expect(sent).toHaveLength(1);
    expect(sent[0]).toHaveLength(BATCH_SIZE);
    tracker.flush();
    expect(sent).toHaveLength(1);
  });

  it("never lets a back time go below zero", () => {
    const send = vi.fn();
    let t = 5000;
    const tracker = createTracker(send, () => t);
    tracker.view("/a");
    t = 4000;
    tracker.markBack();
    t = 4100;
    tracker.view("/b");
    tracker.flush();
    expect(send.mock.calls[0][0][1]).toMatchObject({ t: "back", after: 0 });
  });
});
