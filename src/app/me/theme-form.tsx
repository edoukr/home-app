"use client";

import { useOptimistic, useState, useTransition } from "react";
import { THEMES, THEME_LABELS, themeAttr, type Theme } from "@/lib/theme";
import { SaveStatus } from "@/app/settings/save-status";
import { saveThemeAction } from "./actions";

/** Paint the page in a theme now, before the server answers. */
export function paintTheme(theme: Theme) {
  const attr = themeAttr(theme);
  if (attr) document.documentElement.dataset.theme = attr;
  else delete document.documentElement.dataset.theme;
}

/** "מראה": light, dark or like the phone. A tap paints at once and saves; "נשמר" says it reached the server. */
export function ThemeForm({ theme }: { theme: Theme }) {
  const [shown, setShown] = useOptimistic(theme);
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState({ saved: false, error: "" });
  return (
    <section aria-labelledby="theme-title" data-testid="me-theme">
      <h2 id="theme-title" className="section-title">מראה</h2>
      <div className="seg" role="group" aria-labelledby="theme-title">
        {THEMES.map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={shown === t}
            data-testid={`theme-${t}`}
            onClick={() => {
              setStatus({ saved: false, error: "" });
              paintTheme(t);
              startTransition(async () => {
                setShown(t);
                const error = await saveThemeAction(t);
                setStatus({ saved: !error, error });
              });
            }}
          >
            {THEME_LABELS[t]}
          </button>
        ))}
      </div>
      {status.error && <small className="field-error" role="alert">{status.error}</small>}
      <SaveStatus pending={pending} saved={status.saved} testId="me-theme-status" />
    </section>
  );
}
