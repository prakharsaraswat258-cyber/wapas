import "server-only";
import { headers } from "next/headers";

function isSafeHost(host: string): boolean {
  if (!host) return false;
  if (/^localhost(:\d+)?$/.test(host) || /^127\.0\.0\.1(:\d+)?$/.test(host)) {
    return true;
  }
  if (/^[a-zA-Z0-9.-]+\.(wapas\.in|pages\.dev|workers\.dev|vercel\.app)$/.test(host) || host === "wapas.in") {
    return true;
  }
  return false;
}

/** The site's origin: NEXT_PUBLIC_SITE_URL, or the request's own host when it's not set. */
export async function siteUrl(): Promise<string> {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) return configured.replace(/\/+$/, "");
  const h = await headers();
  const rawHost = h.get("host");
  const forwardedHost = h.get("x-forwarded-host");
  const host = (forwardedHost && isSafeHost(forwardedHost))
    ? forwardedHost
    : (rawHost && isSafeHost(rawHost))
      ? rawHost
      : "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") || host.startsWith("127.0.0.1") ? "http" : "https");
  return `${proto}://${host}`;
}
