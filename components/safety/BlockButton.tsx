"use client";

import { useState, useTransition } from "react";
import { Ban } from "lucide-react";
import { setBlock } from "@/app/safety/actions";

/**
 * "Block [name]" (rule A3), with one confirm step. Blocking closes any open
 * chat between you, and the item reopens for others. With `unblock`, the same
 * button lifts the block.
 */
export function BlockButton({ claimId, name, unblock = false }: { claimId: string; name: string; unblock?: boolean }) {
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function run() {
    setError(null);
    start(async () => {
      const result = await setBlock(claimId, !unblock);
      if (result.ok) {
        setConfirming(false);
        setMessage(result.message);
      } else {
        setError(result.error);
      }
    });
  }

  if (message) {
    return (
      <p role="status" className="text-small text-ink">
        {message}
      </p>
    );
  }

  if (unblock) {
    return (
      <div className="flex flex-col items-start gap-1">
        <button
          type="button"
          disabled={pending}
          onClick={run}
          className="inline-flex min-h-11 items-center text-small font-bold text-teal underline underline-offset-4"
        >
          {pending ? "Saving…" : `Unblock ${name}`}
        </button>
        {error && <p className="text-small font-bold text-alert">{error}</p>}
      </div>
    );
  }

  if (!confirming) {
    return (
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="inline-flex min-h-11 items-center gap-1.5 text-small font-bold text-alert underline-offset-4 hover:underline"
      >
        <Ban className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
        Block {name}
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-card border border-line bg-white p-3">
      <p className="text-small text-ink">
        Block {name}? They won&apos;t be able to message you or claim your items, and any chat between you closes.
      </p>
      <div className="flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={run}
          className="inline-flex min-h-11 items-center justify-center rounded-pill bg-alert px-4 font-bold text-white disabled:opacity-60"
        >
          {pending ? "Blocking…" : `Yes, block ${name}`}
        </button>
        <button
          type="button"
          disabled={pending}
          onClick={() => setConfirming(false)}
          className="inline-flex min-h-11 items-center px-2 text-small text-teal underline underline-offset-4"
        >
          Cancel
        </button>
      </div>
      {error && <p className="text-small font-bold text-alert">{error}</p>}
    </div>
  );
}
