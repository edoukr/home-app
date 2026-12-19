"use client";

import { useEffect } from "react";
import { cookieTheme, themeCookieLine, type Theme } from "@/lib/theme";
import { paintTheme } from "./me/theme-form";

/**
 * A theme picked on another phone: when the saved one differs from this phone's cookie, take it
 * here too, so every page after this one paints in it from the first byte.
 */
export function ThemeSync({ saved }: { saved: Theme }) {
  useEffect(() => {
    if (cookieTheme(document.cookie) === saved) return;
    document.cookie = themeCookieLine(saved);
    paintTheme(saved);
  }, [saved]);
  return null;
}
