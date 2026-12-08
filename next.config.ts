import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: {
    // How long the phone keeps a page it already has (seconds).
    // static: pages prefetched in full (rooms, tabs, back). Short, since two people edit the same data;
    // our own saves clear it at once (revalidatePath).
    // dynamic: a page just visited, so going back to it is instant.
    staleTimes: { static: 60, dynamic: 30 },
  },
};

export default nextConfig;
