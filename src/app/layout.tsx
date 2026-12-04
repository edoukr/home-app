import type { Metadata, Viewport } from "next";
import { Miriam_Libre } from "next/font/google";
import "./globals.css";
import { NavTracker } from "./nav-tracker";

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

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="he" dir="rtl" className={miriam.variable}>
      <body>
        <NavTracker />
        {children}
      </body>
    </html>
  );
}
