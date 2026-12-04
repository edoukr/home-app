"use client";

import { useEffect } from "react";
import { sendReport } from "./web-metrics-reporter";

export default function ErrorBoundary({ error, reset }: { error: Error; reset: () => void }) {
  useEffect(() => {
    sendReport({ type: "error", message: error.message });
  }, [error]);
  return (
    <main>
      <div className="empty" data-testid="app-error">
        <strong>משהו השתבש</strong>
        <button type="button" onClick={reset}>נסו שוב</button>
      </div>
    </main>
  );
}
