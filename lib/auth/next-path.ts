// Where to send someone after sign-in. Only same-site relative paths are
// allowed, so a crafted ?next= can't bounce a user to another site.

const BASE = "http://wapas.invalid";

export function safeNextPath(next: string | null | undefined, fallback = "/"): string {
  if (!next || !next.startsWith("/")) return fallback;
  // "//evil.com" and "/\evil.com" are protocol-relative in browsers.
  if (next.startsWith("//") || next.includes("\\")) return fallback;
  // Control characters (tabs, newlines) are stripped by URL parsers and can
  // turn "/\t/evil.com" into "//evil.com".
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  let url: URL;
  try {
    url = new URL(next, BASE);
  } catch {
    return fallback;
  }
  if (url.origin !== BASE) return fallback;
  const path = `${url.pathname}${url.search}${url.hash}`;
  // Check again after normalising: "/.//evil.com" becomes "//evil.com".
  if (path.startsWith("//") || path.startsWith("/\\")) return fallback;
  return path;
}
