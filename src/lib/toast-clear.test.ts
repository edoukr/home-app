import { describe, expect, it } from "vitest";
import { scrollAboveToast } from "./toast-clear";

describe("scrollAboveToast", () => {
  it.each([
    ["no cards", [], 775, 0],
    ["all above the toast", [{ top: 100, bottom: 200 }], 775, 0],
    ["third card under the toast", [{ top: 400, bottom: 500 }, { top: 700, bottom: 847 }], 775, 80],
    ["card just inside the gap", [{ top: 600, bottom: 770 }], 775, 3],
    ["first covered card only", [{ top: 700, bottom: 800 }, { top: 810, bottom: 900 }], 775, 33],
    ["card too high to scroll fully", [{ top: 20, bottom: 900 }], 775, 20],
    ["card already at top", [{ top: 0, bottom: 900 }], 775, 0],
  ])("%s", (_n, cards, top, want) => {
    expect(scrollAboveToast(cards, top)).toBe(want);
  });
});
