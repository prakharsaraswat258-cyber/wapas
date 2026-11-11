import type { MetadataRoute } from "next";

// Installable app (phase 08): on the home screen, alerts work on phones
// (iPhone needs this for push at all, iOS 16.4+).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Wapas",
    short_name: "Wapas",
    description: "Campus lost and found. Returning it takes a minute.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#F7F6F1",
    theme_color: "#0F5E54",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
