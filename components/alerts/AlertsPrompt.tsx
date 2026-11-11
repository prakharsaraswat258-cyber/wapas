"use client";

import { BellRing, Share } from "lucide-react";
import { usePushAlerts } from "@/components/alerts/usePushAlerts";

/** The iPhone route to alerts: push only works once Wapas is on the home screen. */
export function IphoneHint() {
  return (
    <p className="text-body text-ink">
      On iPhone: tap Share{" "}
      <Share className="inline size-4 align-[-2px] text-teal" strokeWidth={1.75} aria-hidden="true" />, then &lsquo;Add to Home
      Screen&rsquo;, then open Wapas from there to get alerts.
    </p>
  );
}

/**
 * One-tap alerts offer (F-2 Posted, Inbox). The browser's permission question
 * appears only after the tap. Says nothing if alerts are on, blocked or not
 * possible here; Settings explains a block.
 */
export function AlertsPrompt({ line }: { line: string }) {
  const { state, busy, error, enable } = usePushAlerts();

  if (state === "ios-install") {
    return (
      <div data-testid="alerts-prompt" className="flex items-start gap-3 rounded-card border border-line bg-white p-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-teal text-white">
          <BellRing className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <IphoneHint />
      </div>
    );
  }
  if (state !== "off") return null;

  return (
    <div data-testid="alerts-prompt" className="rounded-card border border-line bg-white p-3">
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-pill bg-teal text-white">
          <BellRing className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <p className="font-bold text-ink">{line}</p>
      </div>
      <button
        type="button"
        onClick={() => void enable()}
        disabled={busy}
        className="mt-3 flex min-h-11 w-full items-center justify-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal disabled:opacity-60"
      >
        {busy ? "Turning on…" : "Turn on alerts"}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-small text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
