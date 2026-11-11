"use client";

import { useState } from "react";
import { unsubscribeUser } from "@/app/alerts/actions";
import { signOut } from "@/app/auth/actions";

/** Signing out also stops this phone's alerts, so the next person to use it doesn't see them. */
export function SignOutButton() {
  const [busy, setBusy] = useState(false);

  async function leave() {
    setBusy(true);
    try {
      const reg = "serviceWorker" in navigator ? await navigator.serviceWorker.getRegistration() : undefined;
      const subscription = await reg?.pushManager?.getSubscription();
      if (subscription) {
        const endpoint = subscription.endpoint;
        await subscription.unsubscribe();
        await unsubscribeUser(endpoint);
      }
    } catch {
      // Signing out matters more than tidying up alerts.
    }
    await signOut();
  }

  return (
    <button
      type="button"
      onClick={() => void leave()}
      disabled={busy}
      className="inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal disabled:opacity-60"
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
