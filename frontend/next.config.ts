import type { NextConfig } from "next";
import path from "node:path";

const config: NextConfig = {
  // ABI and deployment records are shared with the contract project at repo root.
  turbopack: { root: path.resolve(__dirname, "..") },
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'" },
    ] }];
  },
};

export default config;
