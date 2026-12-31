"use client";

import { useEffect } from "react";
import { sendReport } from "./web-metrics-reporter";
import { reloadIfNewVersion } from "./new-version";

export default function ErrorBoundary({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    // The app was updated while this page was open: reload it instead of "something went wrong".
    if (reloadIfNewVersion(error)) return;
    sendReport({ type: "error", message: error.message });
  }, [error]);
  return (
    <main>
      <div className="empty" data-testid="app-error">
        <strong>משהו השתבש</strong>
        <button type="button" className="button" onClick={reset}>נסו שוב</button>
      </div>
    </main>
  );
}
