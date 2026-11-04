"use client";

import { LogIn } from "lucide-react";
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
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
      <p className="mt-2 text-stone">{finishing ? "One more step and you're in." : message}</p>
      <button
        type="button"
        onClick={() => void requireAccount({ reason, draft: null })}
        className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        <LogIn className="size-5" strokeWidth={1.75} aria-hidden="true" />
        {finishing ? "Finish signing in" : "Sign in"}
      </button>
      {sheet}
    </section>
  );
}
