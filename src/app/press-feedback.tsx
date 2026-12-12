"use client";

import { useEffect } from "react";
import { onPressHaptic, onSubmitMark } from "@/lib/press";

/**
 * Makes every tap answer at once, on every page:
 * - iOS Safari runs `:active` (the press look in globals.css) only when the page listens to touches.
 * - A sent form marks its button until the answer comes (see `markSending`), so a slow server
 *   never looks like a missed tap.
 * - A touched button ticks (a short vibration) where the phone allows it.
 */
export function PressFeedback() {
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    document.addEventListener("submit", onSubmitMark, true);
    const haptic = (e: Event) => onPressHaptic(e);
    document.addEventListener("pointerdown", haptic, { passive: true });
    return () => {
      document.removeEventListener("pointerdown", haptic);
      document.removeEventListener("touchstart", noop);
      document.removeEventListener("submit", onSubmitMark, true);
    };
  }, []);
  return null;
}
