"use client";

import { useState, useTransition } from "react";
import { answerFollowUp, withdrawClaim } from "@/app/claims/actions";
import { FOLLOW_UP_MAX } from "@/lib/claims/rules";
import { inputClass, quietLink, secondaryButton } from "./styles";

/** The claimant answers the finder's one follow-up question, once. */
export function FollowUpAnswer({ claimId, question, finderName }: { claimId: string; question: string; finderName: string }) {
  const [answer, setAnswer] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      className="mt-4 rounded-card border-[1.5px] border-teal bg-white p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setError(null);
        start(async () => {
          const result = await answerFollowUp(claimId, answer);
          if (!result.ok) setError(result.error);
        });
      }}
    >
      <p className="text-small text-stone">{finderName} asks one more thing:</p>
      <label htmlFor="follow-up-answer" className="mt-1 block font-display text-h3 font-bold text-ink">
        {question}
      </label>
      <input
        id="follow-up-answer"
        value={answer}
        onChange={(e) => setAnswer(e.target.value)}
        maxLength={FOLLOW_UP_MAX}
        autoComplete="off"
        required
        className={inputClass}
      />
      <p className="mt-1 text-small text-stone">You can answer once.</p>
      <p aria-live="polite" className="mt-2 min-h-5 text-small font-bold text-alert">
        {error}
      </p>
      <button type="submit" disabled={pending || !answer.trim()} className={secondaryButton}>
        {pending ? "Sending…" : "Send answer"}
      </button>
    </form>
  );
}

/** Withdraw an open claim (two taps, so it isn't done by accident). */
export function WithdrawClaim({ claimId }: { claimId: string }) {
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!asking) {
    return (
      <button type="button" onClick={() => setAsking(true)} className={`${quietLink} mt-4 text-small`}>
        Not yours after all? Withdraw your claim
      </button>
    );
  }
  return (
    <div className="mt-4 flex flex-wrap items-center gap-3">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await withdrawClaim(claimId);
            if (!result.ok) setError(result.error);
          })
        }
        className={secondaryButton}
      >
        {pending ? "Withdrawing…" : "Yes, withdraw"}
      </button>
      <button type="button" onClick={() => setAsking(false)} className={`${quietLink} text-small`}>
        Keep my claim
      </button>
      {error && (
        <p role="alert" className="w-full text-small font-bold text-alert">
          {error}
        </p>
      )}
    </div>
  );
}
