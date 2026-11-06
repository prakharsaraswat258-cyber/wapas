"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { INBOX_READ_EVENT } from "./MarkInboxRead";

/**
 * The bell on every screen, with a dot while something in the inbox is unread.
 * Checked in the browser (RLS returns only my own rows): on every page change,
 * when the tab comes back into view, and once a minute while it's open.
 */
export function InboxBell() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();
    async function check() {
      try {
        const { data } = await supabase.auth.getClaims();
        if (!data?.claims?.sub) {
          if (!cancelled) setUnread(false);
          return;
        }
        const { count } = await supabase
          .from("notifications")
          .select("id", { count: "exact", head: true })
          .is("read_at", null);
        if (!cancelled) setUnread((count ?? 0) > 0);
      } catch {
        // Offline: keep whatever the dot showed.
      }
    }
    void check();
    const onVisible = () => document.visibilityState === "visible" && void check();
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(INBOX_READ_EVENT, check);
    const timer = window.setInterval(() => document.visibilityState === "visible" && void check(), 60_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(INBOX_READ_EVENT, check);
    };
  }, [pathname]);

  return (
    <Link
      href="/me/inbox"
      aria-label={unread ? "Inbox, new updates" : "Inbox"}
      className="relative -mr-2 flex size-11 items-center justify-center rounded-pill text-teal"
    >
      <Bell className="size-6" strokeWidth={1.75} aria-hidden="true" />
      {unread && (
        <span
          data-testid="inbox-unread-dot"
          aria-hidden="true"
          className="absolute top-2 right-2.5 size-3 rounded-pill border-2 border-ink bg-lime"
        />
      )}
    </Link>
  );
}
