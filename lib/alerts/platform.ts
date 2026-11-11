// What this browser can do about alerts. Pure, so tests can pass any browser.

export type AlertsState =
  /** Still checking. */
  | "loading"
  /** No web push here at all (old browser, in-app browser). */
  | "unsupported"
  /** iPhone/iPad Safari, not opened from the home screen: push needs the app installed first. */
  | "ios-install"
  /** The person blocked notifications for this site. */
  | "denied"
  | "off"
  | "on";

export type BrowserFacts = {
  userAgent: string;
  maxTouchPoints: number;
  standalone: boolean;
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  permission: "default" | "granted" | "denied" | null;
  subscribed: boolean;
};

/** iPhone, iPod, or an iPad (which reports itself as a Mac with a touch screen). */
export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  return /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && maxTouchPoints > 1);
}

export function alertsState(f: BrowserFacts): AlertsState {
  if (isIos(f.userAgent, f.maxTouchPoints) && !f.standalone) return "ios-install";
  if (!f.hasServiceWorker || !f.hasPushManager || f.permission === null) return "unsupported";
  if (f.permission === "denied") return "denied";
  if (f.permission === "granted" && f.subscribed) return "on";
  return "off";
}

/** The VAPID public key (base64url) as the bytes pushManager.subscribe wants. From the Next.js PWA guide. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(new ArrayBuffer(rawData.length));
  for (let i = 0; i < rawData.length; ++i) outputArray[i] = rawData.charCodeAt(i);
  return outputArray;
}
