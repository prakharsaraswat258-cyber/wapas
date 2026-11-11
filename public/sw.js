// Wapas service worker: alerts only (phase 08). No offline caching in V1.
// Served from /sw.js with no-cache headers (next.config.ts), scope "/".

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

/** Only paths inside Wapas, never another site. */
function safePath(url) {
  return typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? url : "/me/inbox";
}

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" && data.title ? data.title : "Wapas";
  const options = {
    body: typeof data.body === "string" ? data.body : "You have an update.",
    icon: "/icons/icon-192.png",
    badge: "/icons/badge-96.png",
    // Same tag: a repeat replaces the last one instead of piling up.
    tag: typeof data.tag === "string" ? data.tag : "wapas",
    renotify: true,
    data: { url: safePath(data.url) },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = safePath(event.notification.data && event.notification.data.url);
  const target = new URL(path, self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // An open Wapas tab: bring it forward and go to the alert's page.
      for (const client of windows) {
        if (new URL(client.url).origin === self.location.origin && "focus" in client) {
          await client.focus();
          if ("navigate" in client) await client.navigate(target);
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});
