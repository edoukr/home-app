import type { Metadata, Viewport } from "next";
import { Miriam_Libre } from "next/font/google";
import "./globals.css";
import { auth } from "@/auth";
import { feedbackEnabled } from "@/lib/feedback";
import { FeedbackButton } from "./feedback/feedback-button";
import { BottomNav } from "./bottom-nav";
import { NavTracker } from "./nav-tracker";
import { PressFeedback } from "./press-feedback";
import { NewVersion } from "./new-version";
import { Suspense } from "react";
import { WebMetricsReporter } from "./web-metrics-reporter";
import { UsageTracker } from "./usage-tracker";

// One family for now. To swap in a custom font later, replace this with
// next/font/local and keep the --font-display / --font-sans variables.
const miriam = Miriam_Libre({ subsets: ["hebrew", "latin"], variable: "--font-miriam" });

export const metadata: Metadata = {
  title: "בית",
  description: "הבית שלנו, במקום אחד",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fff8ec" },
    { media: "(prefers-color-scheme: dark)", color: "#0f2e4a" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const signedIn = !!(await auth())?.user?.email;
  const showFeedback = feedbackEnabled() && signedIn;
  return (
    <html lang="he" dir="rtl" className={miriam.variable}>
      <body>
        <NavTracker />
        <PressFeedback />
        <NewVersion />
        {signedIn && <WebMetricsReporter />}
        {signedIn && (
          <Suspense fallback={null}>
            <UsageTracker />
          </Suspense>
        )}
        {children}
        {showFeedback && (
          <footer className="feedback-footer">
            <FeedbackButton />
          </footer>
        )}
        {signedIn && <BottomNav />}
      </body>
    </html>
  );
}
