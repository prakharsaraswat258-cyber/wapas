"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * A thin teal bar across the top that starts the moment someone taps a link to
 * another page, and goes away when that page arrives. Without it, a tap on a
 * slow network looks like nothing happened. Fast (prefetched) pages arrive before
 * the bar's short delay, so they never flash it.
 */
export function NavProgress() {
  const pathname = usePathname();
  const search = useSearchParams();
  const here = `${pathname}?${search.toString()}`;
  // The page we were on when a tap started a navigation. Once the URL changes,
  // `here` no longer matches it and the bar finishes on its own.
  const [from, setFrom] = useState<string | null>(null);
  const loading = from !== null && from === here;

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor || anchor.hasAttribute("download")) return;
      if (anchor.target && anchor.target !== "_self") return;
      let url: URL;
      try {
        url = new URL(anchor.href, window.location.href);
      } catch {
        return;
      }
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search) return;
      setFrom(`${window.location.pathname}?${new URLSearchParams(window.location.search).toString()}`);
    }
    // Capture phase: Next's Link cancels the click's default before it bubbles up.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // Never stick: give up after 12 s (an error page, a cancelled navigation).
  useEffect(() => {
    if (!loading) return;
    const timer = window.setTimeout(() => setFrom(null), 12_000);
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <div
      aria-hidden="true"
      data-loading={loading ? "true" : undefined}
      className="nav-progress pointer-events-none fixed inset-x-0 top-0 z-50 h-[3px] print:hidden"
    />
  );
}
