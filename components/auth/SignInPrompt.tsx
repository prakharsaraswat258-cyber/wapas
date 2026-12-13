"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, LogIn } from "lucide-react";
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
  action,
  inline = false,
}: {
  /** Inside another page's layout (no page padding, a smaller heading, a main-action button). */
  inline?: boolean;
  title: string;
  /** What the button does, in the person's words ("Claim it"). Defaults to signing in. */
  action?: string;
  message: string;
  reason: string;
  /** Signed in, but the first-sign-in step isn't done yet. */
  finishing: boolean;
}) {
  const { requireAccount, sheet } = useSignInSheet({ id: "account-page", onResume: () => {} });
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const wrap = inline ? "mt-6" : "px-side pt-8 pb-12";
  const heading = inline ? "font-display text-h2 font-bold text-ink" : "font-display text-h1 font-bold text-ink";
  const button = inline
    ? "mt-5 flex min-h-13 w-full items-center justify-center gap-2 btn-lime rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink disabled:opacity-60"
    : "mt-6 inline-flex min-h-11 items-center gap-2 btn-secondary disabled:opacity-60";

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
      <section className={wrap}>
        <h1 className={heading}>{title}</h1>
        <p className="mt-2 text-stone">{inline ? message : "No sign-in needed right now. Tap below to carry on."}</p>
        <button
          type="button"
          disabled={starting}
          onClick={() => void startTesting()}
          className={button}
        >
          {starting ? "Opening…" : (action ?? "Carry on")}
          <ArrowRight className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </button>
        {sheet}
      </section>
    );
  }

  return (
    <section className={wrap}>
      <h1 className={heading}>{title}</h1>
      <p className="mt-2 text-stone">{finishing ? "One more step and you're in." : message}</p>
      <button
        type="button"
        onClick={() => void requireAccount({ reason, draft: null })}
        className={button}
      >
        <LogIn className="size-5" strokeWidth={1.75} aria-hidden="true" />
        {finishing ? "Finish signing in" : action ? `Sign in to ${action.charAt(0).toLowerCase()}${action.slice(1)}` : "Sign in"}
      </button>
      {sheet}
    </section>
  );
}
