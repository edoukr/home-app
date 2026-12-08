"use client";

import { useEffect } from "react";
import { onSubmitMark } from "@/lib/press";

/**
 * Makes every tap answer at once, on every page:
 * - iOS Safari runs `:active` (the press look in globals.css) only when the page listens to touches.
 * - A sent form marks its button until the answer comes (see `markSending`), so a slow server
 *   never looks like a missed tap.
 */
export function PressFeedback() {
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    document.addEventListener("submit", onSubmitMark, true);
    return () => {
      document.removeEventListener("touchstart", noop);
      document.removeEventListener("submit", onSubmitMark, true);
    };
  }, []);
  return null;
}
