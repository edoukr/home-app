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
import { cookies } from "next/headers";
import { THEME_COOKIE, cleanTheme, themeAttr, themeColor } from "@/lib/theme";

// One family for now. To swap in a custom font later, replace this with
// next/font/local and keep the --font-display / --font-sans variables.
const miriam = Miriam_Libre({ subsets: ["hebrew", "latin"], variable: "--font-miriam" });

export const metadata: Metadata = {
  title: { template: "%s · בית", default: "בית" },
  description: "הבית שלנו, במקום אחד",
};

/** The theme picked in "שלי", from its cookie: paints from the first byte, with no extra read. */
async function pickedTheme() {
  return cleanTheme((await cookies()).get(THEME_COOKIE)?.value);
}

export async function generateViewport(): Promise<Viewport> {
  const picked = themeColor(await pickedTheme());
  return {
    width: "device-width",
    initialScale: 1,
    themeColor: picked ?? [
      { media: "(prefers-color-scheme: light)", color: "#fff8ec" },
      { media: "(prefers-color-scheme: dark)", color: "#0f2e4a" },
    ],
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const signedIn = !!(await auth())?.user?.email;
  const showFeedback = feedbackEnabled() && signedIn;
  const theme = themeAttr(await pickedTheme());
  return (
    <html lang="he" dir="rtl" className={miriam.variable} data-theme={theme}>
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
