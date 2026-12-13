"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, LogIn } from "lucide-react";
import { TEST_MODE } from "@/lib/test-mode";
import { ensureTestSession } from "./test-session";
import { useSignInSheet } from "./useSignInSheet";

// The signed-out view of an account page (/me, /me/settings). The sheet opens
// on tap, not on arrival: no sign-up walls. After sign-in the page refreshes
// into its signed-in view.
export function SignInPrompt({
  title,
  message,
  reason,
  finishing,
}: {
  title: string;
  message: string;
  reason: string;
  /** Signed in, but the first-sign-in step isn't done yet. */
  finishing: boolean;
}) {
  const { requireAccount, sheet } = useSignInSheet({ id: "account-page", onResume: () => {} });
  const router = useRouter();
  const [starting, setStarting] = useState(false);

  // Test mode: one tap makes a test account and shows the page. If anonymous
  // sign-in is off in Supabase, it falls back to the normal sheet.
  async function startTesting() {
    setStarting(true);
    const ok = await ensureTestSession();
    if (ok) router.refresh();
    else await requireAccount({ reason, draft: null });
    setStarting(false);
  }

  if (TEST_MODE) {
    return (
      <section className="px-side pt-8 pb-12">
        <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
        <p className="mt-2 text-stone">Test mode is on, so no sign-in is needed.</p>
        <button
          type="button"
          disabled={starting}
          onClick={() => void startTesting()}
          className="mt-6 inline-flex min-h-11 items-center gap-2 btn-secondary disabled:opacity-60"
        >
          <FlaskConical className="size-5" strokeWidth={1.75} aria-hidden="true" />
          {starting ? "Starting…" : "Start testing"}
        </button>
        {sheet}
      </section>
    );
  }

  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
      <p className="mt-2 text-stone">{finishing ? "One more step and you're in." : message}</p>
      <button
        type="button"
        onClick={() => void requireAccount({ reason, draft: null })}
        className="mt-6 inline-flex min-h-11 items-center gap-2 btn-secondary"
      >
        <LogIn className="size-5" strokeWidth={1.75} aria-hidden="true" />
        {finishing ? "Finish signing in" : "Sign in"}
      </button>
      {sheet}
    </section>
  );
}
