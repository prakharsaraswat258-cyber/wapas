"use client";

import { useState, useTransition } from "react";
import { setReturnersList } from "@/app/me/settings/actions";

/** B-4: off by default. Shows your first name and returns on the Returners list (phase 12). */
export function ReturnersToggle({ on }: { on: boolean }) {
  const [checked, setChecked] = useState(on);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <div>
      <label className="flex min-h-12 cursor-pointer items-start justify-between gap-4">
        <span>
          <span className="block font-bold text-ink">Show me on the Returners list</span>
          <span className="block text-small text-stone">
            Your first name and how many things you&apos;ve returned. Off unless you turn it on.
          </span>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={pending}
          onChange={(e) => {
            const next = e.target.checked;
            setChecked(next);
            setError(null);
            start(async () => {
              const result = await setReturnersList(next);
              if (!result.ok) {
                setChecked(!next);
                setError(result.error);
              }
            });
          }}
          className="mt-1 size-6 shrink-0 accent-teal"
        />
      </label>
      {error && (
        <p role="alert" className="text-small font-bold text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
