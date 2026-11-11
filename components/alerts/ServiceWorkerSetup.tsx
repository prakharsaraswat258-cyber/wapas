"use client";

import { useEffect } from "react";
import { captureInstallPrompt, clearInstallPrompt } from "@/components/alerts/installPrompt";

/** Mounted once in the layout: keeps /sw.js current and holds Android's install offer. */
export function ServiceWorkerSetup() {
  useEffect(() => {
    window.addEventListener("beforeinstallprompt", captureInstallPrompt);
    window.addEventListener("appinstalled", clearInstallPrompt);
    if ("serviceWorker" in navigator) {
      void navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => {});
    }
    return () => {
      window.removeEventListener("beforeinstallprompt", captureInstallPrompt);
      window.removeEventListener("appinstalled", clearInstallPrompt);
    };
  }, []);
  return null;
}
