"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { subscribeUser, unsubscribeUser } from "@/app/alerts/actions";
import { alertsState, urlBase64ToUint8Array, type AlertsState } from "@/lib/alerts/platform";

export const isStandalone = () =>
  window.matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

async function registration(): Promise<ServiceWorkerRegistration> {
  await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
  return navigator.serviceWorker.ready;
}

/** Alerts on this device: what state they're in, and turning them on and off. */
export function usePushAlerts() {
  const [state, setState] = useState<AlertsState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const synced = useRef(false);

  const check = useCallback(async () => {
    const hasServiceWorker = "serviceWorker" in navigator;
    const hasPushManager = "PushManager" in window;
    const permission = "Notification" in window ? Notification.permission : null;
    let subscription: PushSubscription | null = null;
    if (hasServiceWorker && hasPushManager && permission === "granted") {
      subscription = await (await registration()).pushManager.getSubscription();
    }
    setState(
      alertsState({
        userAgent: navigator.userAgent,
        maxTouchPoints: navigator.maxTouchPoints,
        standalone: isStandalone(),
        hasServiceWorker,
        hasPushManager,
        permission,
        subscribed: subscription !== null,
      }),
    );
    // Keeps the server's copy right: a rotated subscription, or a phone now
    // used by whoever is signed in. Once per screen.
    if (subscription && !synced.current) {
      synced.current = true;
      void subscribeUser(JSON.parse(JSON.stringify(subscription)), navigator.userAgent, true).catch(() => {});
    }
  }, []);

  useEffect(() => {
    // Reads the browser (permission, subscription), which only exists after hydration.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void check().catch(() => setState("unsupported"));
  }, [check]);

  /** Asks the browser's permission: call this only from the person's tap. */
  const enable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await registration();
      const subscription =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!),
        }));
      const result = await subscribeUser(JSON.parse(JSON.stringify(subscription)), navigator.userAgent);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      synced.current = true;
      setState("on");
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const reg = await registration();
      const subscription = await reg.pushManager.getSubscription();
      const endpoint = subscription?.endpoint ?? "";
      await subscription?.unsubscribe();
      const result = await unsubscribeUser(endpoint);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setState("off");
    } catch {
      setError("That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, busy, error, enable, disable };
}
