import { describe, expect, it } from "vitest";
import { routeLook } from "./route-look";

describe("routeLook", () => {
  it("home is its own look", () => {
    expect(routeLook("/")).toEqual({ kind: "home" });
    expect(routeLook("/?mic=1")).toEqual({ kind: "home" });
  });

  it("room roots get the room paint and no back link", () => {
    expect(routeLook("/expenses")).toEqual({ kind: "room", paint: "ochre", back: false });
    expect(routeLook("/expenses?month=2026-11")).toEqual({ kind: "room", paint: "ochre", back: false });
    expect(routeLook("/inventory/")).toEqual({ kind: "room", paint: "sage", back: false });
    expect(routeLook("/chores")).toEqual({ kind: "room", paint: "rose", back: false });
  });

  it("screens inside a room keep its paint and have a back link", () => {
    expect(routeLook("/expenses/new?from=%2F")).toEqual({ kind: "room", paint: "ochre", back: true });
    expect(routeLook("/projects/abc")).toEqual({ kind: "room", paint: "rose", back: true });
    expect(routeLook("/projects")).toEqual({ kind: "room", paint: "rose", back: true });
    expect(routeLook("/smart-home")).toEqual({ kind: "room", paint: "lilac", back: true });
    // Other tabs of a room keep their back link.
    expect(routeLook("/inventory/shopping")).toEqual({ kind: "room", paint: "sage", back: true });
    expect(routeLook("/meals")).toEqual({ kind: "room", paint: "sage", back: true });
    expect(routeLook("/expenses/trends")).toEqual({ kind: "room", paint: "ochre", back: true });
    expect(routeLook("/settings/stores")).toEqual({ kind: "room", paint: "sky", back: true });
    expect(routeLook("/house-book#x")).toEqual({ kind: "room", paint: "rose", back: true });
  });

  it("screens outside the rooms have no paint", () => {
    expect(routeLook("/privacy")).toEqual({ kind: "room", paint: null, back: true });
  });
});
