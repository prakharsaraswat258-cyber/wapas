"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Mail, X } from "lucide-react";
import { completeProfile, recordSignIn } from "@/app/auth/actions";
import { BlockTag } from "@/components/found/BlockTag";
import { FIRST_NAME_MAX, isProfileComplete } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/client";
import { CODE_LENGTH, CodeBoxes } from "./CodeBoxes";
import { GoogleMark } from "./GoogleMark";

export type SheetStep = "choose" | "email" | "code" | "profile";

// Supabase allows one code request per email every 60 seconds.
const RESEND_SECONDS = 60;

const NO_CONNECTION = "No connection. Check your data or Wi-Fi and try again.";
const WRONG_CODE = "That code didn't work. Check the email or resend.";

function isNetworkError(error: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const name = (error as { name?: string } | null)?.name;
  return name === "AuthRetryableFetchError" || error instanceof TypeError;
}

const headings: Record<SheetStep, string> = {
  choose: "One quick step",
  email: "What's your email?",
  code: "Check your email",
  profile: "Nearly there",
};

// The sign-in sheet: a bottom sheet on phones, a centred card on wider screens.
// It sits over the page, so nothing the person typed underneath is lost.
// Opened through useSignInSheet, which decides the first step.
export function SignInSheet({
  reason,
  startStep,
  prefillName,
  nextPath,
  onClose,
  onBeforeGoogle,
  onDone,
}: {
  /** Why it opened, e.g. "to post this". */
  reason: string;
  startStep: SheetStep;
  prefillName: string | null;
  /** Where Google should send the person back to. */
  nextPath: string;
  onClose: () => void;
  /** Save the page's draft before the Google redirect. */
  onBeforeGoogle: () => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [step, setStep] = useState<SheetStep>(startStep);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [firstName, setFirstName] = useState(prefillName ?? "");
  const [ageOk, setAgeOk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  const lastTried = useRef("");

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
    // Back from Google's page (bfcache): the button shouldn't stay stuck on "Opening Google…".
    const onShow = (e: PageTransitionEvent) => e.persisted && setBusy(false);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const waitSeconds = Math.max(0, Math.ceil((resendAt - now) / 1000));
  useEffect(() => {
    if (waitSeconds === 0) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waitSeconds]);

  function go(next: SheetStep) {
    setError(null);
    setStep(next);
  }

  async function continueWithGoogle() {
    setError(null);
    setBusy(true);
    onBeforeGoogle();
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(nextPath)}` },
    });
    if (error) {
      setBusy(false);
      setError(isNetworkError(error) ? NO_CONNECTION : "Google sign-in didn't open. Try again, or use email.");
    }
  }

  async function sendCode(e?: React.FormEvent) {
    e?.preventDefault();
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setError("That email doesn't look right. Check it and try again.");
      return;
    }
    setError(null);
    setBusy(true);
    const { error } = await createClient().auth.signInWithOtp({ email: address });
    setBusy(false);
    if (error) {
      if (isNetworkError(error)) setError(NO_CONNECTION);
      else if (error.status === 429) setError("You've asked for a few codes. Wait a minute, then resend.");
      else setError("We couldn't send a code to that email. Check it and try again.");
      return;
    }
    setEmail(address);
    setCode("");
    lastTried.current = "";
    setResendAt(Date.now() + RESEND_SECONDS * 1000);
    setNow(Date.now());
    go("code");
  }

  async function verify(token: string) {
    if (token.length !== CODE_LENGTH || busy) return;
    lastTried.current = token;
    setError(null);
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.auth.verifyOtp({ email, token, type: "email" });
    if (error || !data.user || !data.session) {
      setBusy(false);
      if (isNetworkError(error)) setError(NO_CONNECTION);
      else if (error?.status === 429) setError("Too many tries. Wait a few minutes, then try again.");
      else if (error?.status && error.status >= 500) setError("Something went wrong on our side. Try again.");
      else setError(WRONG_CODE);
      return;
    }
    try {
      await recordSignIn(data.session.access_token);
    } catch {
      // Logging never blocks signing in.
    }
    const { data: profile } = await supabase
      .from("profiles")
      .select("first_name, age_ok_at, status")
      .eq("id", data.user.id)
      .maybeSingle();
    if (profile?.status === "banned") {
      await supabase.auth.signOut();
      router.push("/banned");
      return;
    }
    setBusy(false);
    if (isProfileComplete(profile)) onDone();
    else {
      setFirstName(profile?.first_name ?? "");
      go("profile");
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await completeProfile({ firstName, ageOk });
      setBusy(false);
      if (result.ok) onDone();
      else setError(result.error);
    } catch (err) {
      setBusy(false);
      setError(isNetworkError(err) ? NO_CONNECTION : "That didn't save. Try again.");
    }
  }

  function onCodeChange(next: string) {
    setCode(next);
    if (error) setError(null);
    // Check as soon as all six digits are in (once per code, so a wrong code isn't retried in a loop).
    if (next.length === CODE_LENGTH && next !== lastTried.current) void verify(next);
  }

  const errorLine = error && (
    <p role="alert" className="mt-3 text-small font-bold text-alert">
      {error}
    </p>
  );

  return (
    <dialog
      ref={dialog}
      aria-labelledby="sign-in-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-card bg-white p-0 text-ink shadow-sheet backdrop:bg-ink/40 md:inset-y-0 md:my-auto md:h-fit md:max-w-[420px] md:rounded-card"
    >
      <div className="px-side pt-3 pb-[calc(24px+env(safe-area-inset-bottom))] md:px-6 md:pt-6 md:pb-6">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-pill bg-line md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <BlockTag name={reason.charAt(0).toUpperCase() + reason.slice(1)} size="sm" className="mt-1 -rotate-2" />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-1 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-pill text-stone"
          >
            <X className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <h2 id="sign-in-heading" className="mt-2 font-display text-h2 font-bold text-ink">
          {headings[step]}
        </h2>

        {step === "choose" && (
          <>
            <p className="mt-1 text-stone">We keep only your first name, email and age tick. Nobody else sees your email.</p>
            <button
              type="button"
              onClick={continueWithGoogle}
              disabled={busy}
              className="mt-5 flex min-h-12 w-full items-center justify-center gap-3 btn-lime rounded-pill bg-lime px-5 font-bold text-ink disabled:opacity-60"
            >
              <span className="flex size-7 items-center justify-center rounded-pill bg-white">
                <GoogleMark className="size-4" />
              </span>
              {busy ? "Opening Google…" : "Continue with Google"}
            </button>
            <button
              type="button"
              onClick={() => go("email")}
              disabled={busy}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-pill font-bold text-teal"
            >
              <Mail className="size-5" strokeWidth={1.75} aria-hidden="true" />
              Use email instead
            </button>
            {errorLine}
          </>
        )}

        {step === "email" && (
          <form onSubmit={sendCode} noValidate>
            <p className="mt-1 text-stone">We&apos;ll email you a 6-digit code. No password.</p>
            <label htmlFor="sign-in-email" className="mt-5 block font-bold">
              Email
            </label>
            <input
              id="sign-in-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(error) || undefined}
              className="mt-2 h-12 w-full rounded-card border-[1.5px] border-line bg-white px-4 text-ink outline-none focus:border-teal"
            />
            {errorLine}
            <button
              type="submit"
              disabled={busy}
              className="mt-5 flex min-h-12 w-full items-center justify-center btn-lime rounded-pill bg-lime px-5 font-bold text-ink disabled:opacity-60"
            >
              {busy ? "Sending…" : "Send code"}
            </button>
            <button
              type="button"
              onClick={() => go("choose")}
              className="mt-2 flex min-h-11 w-full items-center justify-center gap-2 font-bold text-teal"
            >
              <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
              Use Google instead
            </button>
          </form>
        )}

        {step === "code" && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void verify(code);
            }}
          >
            <p className="mt-1 text-stone">
              We sent a code to <span className="font-bold break-all text-ink">{email}</span>.{" "}
              <button type="button" onClick={() => go("email")} className="font-bold link">
                Change email
              </button>
            </p>
            <div className="mt-5">
              <CodeBoxes value={code} onChange={onCodeChange} disabled={busy} invalid={error === WRONG_CODE} />
            </div>
            {errorLine}
            <button
              type="submit"
              disabled={busy || code.length !== CODE_LENGTH}
              className="mt-5 flex min-h-12 w-full items-center justify-center btn-lime rounded-pill bg-lime px-5 font-bold text-ink disabled:opacity-60"
            >
              {busy ? "Checking…" : "Sign in"}
            </button>
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={busy || waitSeconds > 0}
              className="mt-2 flex min-h-11 w-full items-center justify-center font-bold text-teal disabled:font-normal disabled:text-stone"
            >
              {waitSeconds > 0 ? `Resend code in ${waitSeconds} s` : "Resend code"}
            </button>
          </form>
        )}

        {step === "profile" && (
          <form onSubmit={saveProfile} noValidate>
            <p className="mt-1 text-stone">You&apos;re signed in. Two things, once.</p>
            <label htmlFor="sign-in-name" className="mt-5 block font-bold">
              What should we call you?
            </label>
            <p id="sign-in-name-hint" className="text-small text-stone">
              People see your first name only.
            </p>
            <input
              id="sign-in-name"
              autoComplete="given-name"
              autoCapitalize="words"
              autoFocus
              maxLength={FIRST_NAME_MAX}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              aria-describedby="sign-in-name-hint"
              className="mt-2 h-12 w-full rounded-card border-[1.5px] border-line bg-white px-4 text-ink outline-none focus:border-teal"
            />
            <label className="mt-4 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={ageOk}
                onChange={(e) => setAgeOk(e.target.checked)}
                className="mt-0.5 size-6 shrink-0 accent-teal"
              />
              <span>I&apos;m 18 or older, or my parent/guardian is okay with me using Wapas.</span>
            </label>
            {errorLine}
            <button
              type="submit"
              disabled={busy}
              className="mt-5 flex min-h-12 w-full items-center justify-center btn-lime rounded-pill bg-lime px-5 font-bold text-ink disabled:opacity-60"
            >
              {busy ? "Saving…" : "Done"}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
