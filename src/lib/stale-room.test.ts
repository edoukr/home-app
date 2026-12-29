import { describe, expect, it } from "vitest";
import { markRoomChanged, takeRoomChanged } from "./stale-room";

describe("stale room", () => {
  it("is false until something changed", () => {
    expect(takeRoomChanged("service")).toBe(false);
  });
  it("is true once after a change, per room", () => {
    markRoomChanged("service");
    markRoomChanged("service");
    expect(takeRoomChanged("kitchen")).toBe(false);
    expect(takeRoomChanged("service")).toBe(true);
    expect(takeRoomChanged("service")).toBe(false);
  });
});
