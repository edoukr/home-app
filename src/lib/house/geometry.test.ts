import { describe, expect, it } from "vitest";
import { area, bounds, centroid, inTriangle, pointInPolygon, segmentCross, signedArea, triangulate } from "./geometry.ts";
import type { Point } from "./model.ts";

const square: Point[] = [[0, 0], [2, 0], [2, 2], [0, 2]];
const lShape: Point[] = [[0, 0], [4, 0], [4, 1], [1, 1], [1, 3], [0, 3]];

describe("geometry", () => {
  it("measures signed and absolute area", () => {
    expect(signedArea(square)).toBe(4);
    expect(signedArea([...square].reverse())).toBe(-4);
    expect(area([...square].reverse())).toBe(4);
    expect(area(lShape)).toBe(6);
  });

  it("finds the centroid, with a fallback for flat polygons", () => {
    expect(centroid(square)).toEqual([1, 1]);
    expect(centroid([[0, 0], [2, 0], [4, 0]])).toEqual([2, 0]);
  });

  it("tests point in polygon", () => {
    expect(pointInPolygon([1, 1], square)).toBe(true);
    expect(pointInPolygon([3, 1], square)).toBe(false);
    expect(pointInPolygon([2, 2], lShape)).toBe(false);
    expect(pointInPolygon([0.5, 2], lShape)).toBe(true);
  });

  it("computes bounds", () => {
    expect(bounds(lShape)).toEqual({ minX: 0, minY: 0, maxX: 4, maxY: 3 });
  });

  it("finds where segments cross", () => {
    expect(segmentCross([0, 1], [2, 1], [1, 0], [1, 4])).toBeCloseTo(0.25);
    expect(segmentCross([0, 1], [0.5, 1], [1, 0], [1, 4])).toBeNull(); // stops short
    expect(segmentCross([0, 5], [2, 5], [1, 0], [1, 4])).toBeNull(); // misses the wall
    expect(segmentCross([0, 0], [0, 2], [1, 0], [1, 2])).toBeNull(); // parallel
  });

  it("triangulates convex, concave and clockwise polygons", () => {
    const tris = triangulate(lShape);
    expect(tris).toHaveLength(4);
    const sum = tris.reduce((s, [a, b, c]) => s + signedArea([lShape[a], lShape[b], lShape[c]]), 0);
    expect(sum).toBeCloseTo(6);
    for (const [a, b, c] of tris) expect(signedArea([lShape[a], lShape[b], lShape[c]])).toBeGreaterThan(0);
    expect(triangulate([...square].reverse())).toHaveLength(2);
    expect(triangulate([[0, 0], [1, 0], [0, 1]])).toEqual([[0, 1, 2]]);
  });

  it("tests points in a triangle, edges and corners included", () => {
    expect(inTriangle([0.2, 0.2], [0, 0], [1, 0], [0, 1])).toBe(true);
    expect(inTriangle([0, 0], [0, 0], [1, 0], [0, 1])).toBe(true);
    expect(inTriangle([1, 1], [0, 0], [1, 0], [0, 1])).toBe(false);
    expect(inTriangle([0.2, 0.2], [0, 0], [0, 1], [1, 0])).toBe(true); // clockwise
    expect(inTriangle([0.5, 0], [0, 0], [1, 0], [0, 1])).toBe(true); // on an edge
  });

  it("stops on degenerate input instead of looping", () => {
    expect(triangulate([[0, 0], [1, 0], [2, 0], [3, 0]])).toEqual([]);
  });
});
