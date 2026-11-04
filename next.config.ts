import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Host-neutral: photos are pre-sized on the phone, so no host image optimiser.
  images: {
    unoptimized: true,
  },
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
