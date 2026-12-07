"use client";

import { useEffect } from "react";
import { useReportWebVitals } from "next/web-vitals";

const ENDPOINT = "/api/web-metrics";

/** Send one report. Only a type, a number or a short message, and the path. Never form values. */
export function sendReport(payload: { type: string; value?: number; message?: string }) {
  const body = JSON.stringify({ ...payload, page: window.location.pathname });
  try {
    if (!navigator.sendBeacon?.(ENDPOINT, new Blob([body], { type: "application/json" }))) {
      void fetch(ENDPOINT, { method: "POST", body, keepalive: true }).catch(() => {});
    }
  } catch {
    // Reporting must never break the page.
  }
}

const SENT_METRICS = ["LCP", "INP", "CLS", "TTFB"];

/** At module scope so its reference is stable: a new function on each render adds a listener each time. */
export function reportMetric(metric: { name: string; value: number }) {
  // Next also reports FCP and its own timings: the server only wants these four.
  if (SENT_METRICS.includes(metric.name)) sendReport({ type: metric.name, value: metric.value });
}

/** Sends Web Vitals and browser errors to /api/web-metrics. */
export function WebMetricsReporter() {
  useReportWebVitals(reportMetric);

  useEffect(() => {
    const onError = (e: ErrorEvent) => sendReport({ type: "error", message: e.message });
    const onRejection = (e: PromiseRejectionEvent) => {
      const reason: unknown = e.reason;
      sendReport({ type: "error", message: reason instanceof Error ? reason.message : String(reason) });
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
    };
  }, []);
  return null;
}
