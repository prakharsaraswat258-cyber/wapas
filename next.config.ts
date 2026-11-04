import type { NextConfig } from "next";

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;

const nextConfig: NextConfig = {
  // Host-neutral: photos are pre-sized on the phone, so no host image optimiser.
  images: {
    unoptimized: true,
    // Only public photos from our own Supabase storage.
    remotePatterns: supabaseUrl
      ? [new URL(`${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/public/**`)]
      : [],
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
