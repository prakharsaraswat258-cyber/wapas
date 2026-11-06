"use client";

import { useEffect } from "react";
import { markInboxRead } from "@/app/claims/actions";

/** Fired once the inbox has been shown: everything in it counts as read (rule N1). */
export const INBOX_READ_EVENT = "wapas:inbox-read";

export function MarkInboxRead({ unread, newestShown }: { unread: number; newestShown: string | null }) {
  useEffect(() => {
    if (unread === 0 || !newestShown) return;
    void markInboxRead(newestShown).then(() => window.dispatchEvent(new Event(INBOX_READ_EVENT)));
  }, [unread, newestShown]);
  return null;
}
