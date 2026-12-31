import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The Dockerfile copies only what the server needs, which keeps the image small.
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
  // The share card reads its fonts from disk while the app runs.
  outputFileTracingIncludes: { "/api/card": ["./src/assets/*"] },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
