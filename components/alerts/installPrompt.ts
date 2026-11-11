"use client";

import { useSyncExternalStore } from "react";

// Chrome on Android fires beforeinstallprompt once, early, and it must be kept
// until the person taps Install. Mounted in the layout via ServiceWorkerSetup.

export type InstallEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: InstallEvent | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function captureInstallPrompt(event: Event) {
  event.preventDefault();
  deferred = event as InstallEvent;
  changed();
}

export function clearInstallPrompt() {
  deferred = null;
  changed();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallPrompt(): InstallEvent | null {
  return useSyncExternalStore(subscribe, () => deferred, () => null);
}
