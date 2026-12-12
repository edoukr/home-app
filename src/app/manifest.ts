import type { MetadataRoute } from "next";

/** Lets the phone open the app full screen from the home screen, without the address bar. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "בית",
    short_name: "בית",
    description: "הבית שלנו, במקום אחד",
    lang: "he",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0f2e4a",
    theme_color: "#0f2e4a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
