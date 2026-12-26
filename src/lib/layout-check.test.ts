import { describe, expect, it } from "vitest";
import { findClipped, findLayoutProblems, findOverlaps, findSidewaysScroll, type LayoutBox } from "./layout-check";

const box = (over: Partial<LayoutBox>): LayoutBox => ({
  id: 1,
  ancestors: [],
  kind: "text",
  selector: "h1",
  text: "משרד",
  x: 0,
  y: 0,
  width: 100,
  height: 40,
  ...over,
});

describe("findOverlaps", () => {
  it("fails when a button sits on top of a title", () => {
    const title = box({ id: 1 });
    const button = box({ id: 2, kind: "control", selector: "a.header-link", text: "מגמות", x: 60, y: 10, width: 80 });
    const problems = findOverlaps([title, button]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('h1 "משרד"');
    expect(problems[0]).toContain('a.header-link "מגמות"');
  });

  it("fails when two controls overlap", () => {
    const a = box({ id: 1, kind: "control", selector: "button" });
    const b = box({ id: 2, kind: "control", selector: "a", x: 50 });
    expect(findOverlaps([a, b])).toHaveLength(1);
  });

  it("allows two texts to overlap", () => {
    expect(findOverlaps([box({ id: 1 }), box({ id: 2, selector: "p" })])).toEqual([]);
  });

  it("ignores boxes that contain each other, in either order", () => {
    const outer = box({ id: 1, kind: "control", selector: "a" });
    const inner = box({ id: 2, selector: "span", ancestors: [1] });
    expect(findOverlaps([outer, inner])).toEqual([]);
    expect(findOverlaps([inner, outer])).toEqual([]);
  });

  it("ignores boxes that only touch or are apart", () => {
    const a = box({ id: 1 });
    const touching = box({ id: 2, kind: "control", x: 100 });
    const below = box({ id: 3, kind: "control", y: 41 });
    const barely = box({ id: 4, kind: "control", x: 99 });
    expect(findOverlaps([a, touching])).toEqual([]);
    expect(findOverlaps([a, below])).toEqual([]);
    expect(findOverlaps([a, barely])).toEqual([]);
  });

  it("shortens long text in the message", () => {
    const long = "א".repeat(60);
    const problems = findOverlaps([box({ id: 1, text: long }), box({ id: 2, kind: "control" })]);
    expect(problems[0]).toContain("א".repeat(40) + "…");
    expect(problems[0]).not.toContain("א".repeat(41));
  });
});

describe("findSidewaysScroll", () => {
  it("fails when wider than the viewport", () => {
    expect(findSidewaysScroll({ scrollWidth: 420, clientWidth: 360 })[0]).toContain("420px");
  });
  it("passes when equal", () => {
    expect(findSidewaysScroll({ scrollWidth: 360, clientWidth: 360 })).toEqual([]);
  });
  it("names up to 3 elements that stick out", () => {
    const wide = [1, 2, 3, 4].map((i) => ({ selector: `span.n${i}`, text: `שם ${i}`, left: -6.4, right: 300 }));
    const [msg] = findSidewaysScroll({ scrollWidth: 418, clientWidth: 412, wide });
    expect(msg).toContain('sticks out: span.n1 "שם 1" spans x -6..300; span.n2');
    expect(msg).toContain("span.n3");
    expect(msg).not.toContain("span.n4");
  });
  it("says nothing more when no element was found", () => {
    expect(findSidewaysScroll({ scrollWidth: 418, clientWidth: 412, wide: [] })[0]).not.toContain("sticks out");
  });
});

describe("findClipped", () => {
  const item = { selector: "div.name", text: "שם ארוך", scrollWidth: 200, clientWidth: 100, ellipsis: false };
  it("fails on cut text", () => {
    expect(findClipped([item])[0]).toContain('div.name "שם ארוך"');
  });
  it("allows ellipsis on purpose", () => {
    expect(findClipped([{ ...item, ellipsis: true }])).toEqual([]);
  });
  it("allows text that fits", () => {
    expect(findClipped([{ ...item, scrollWidth: 100 }])).toEqual([]);
  });
});

describe("findLayoutProblems", () => {
  it("collects everything", () => {
    const problems = findLayoutProblems({
      scrollWidth: 400,
      clientWidth: 360,
      boxes: [box({ id: 1 }), box({ id: 2, kind: "control" })],
      clipped: [{ selector: "p", text: "x", scrollWidth: 9, clientWidth: 5, ellipsis: false }],
    });
    expect(problems).toHaveLength(3);
  });
  it("is empty for a clean page", () => {
    expect(findLayoutProblems({ scrollWidth: 360, clientWidth: 360, boxes: [], clipped: [] })).toEqual([]);
  });
});
