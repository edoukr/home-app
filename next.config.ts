import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  // OAuth discovery for the MCP endpoint (src/lib/mcp-oauth.ts). Clients may add the resource path.
  async rewrites() {
    return [
      { source: "/.well-known/oauth-protected-resource", destination: "/api/mcp/meta/resource" },
      { source: "/.well-known/oauth-protected-resource/:path*", destination: "/api/mcp/meta/resource" },
      { source: "/.well-known/oauth-authorization-server", destination: "/api/mcp/meta/server" },
      { source: "/.well-known/oauth-authorization-server/:path*", destination: "/api/mcp/meta/server" },
    ];
  },
  // The consent page grants Claude access: no other site may show it in a frame (clickjacking).
  async headers() {
    return [
      {
        source: "/mcp/authorize",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
  experimental: {
    // How long the phone keeps a page it already has (seconds).
    // static: pages prefetched in full (rooms, tabs, back). Short, since two people edit the same data;
    // our own saves clear it at once (revalidatePath).
    // dynamic: a page just visited, so going back to it is instant.
    staleTimes: { static: 60, dynamic: 30 },
  },
};

export default nextConfig;
