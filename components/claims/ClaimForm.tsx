"use client";

import { useState, useTransition } from "react";
import { Send } from "lucide-react";
import { sendClaim } from "@/app/claims/actions";
import { useSignInSheet } from "@/components/auth/useSignInSheet";
import { ANSWER_MAX, NOTE_MAX } from "@/lib/claims/rules";
import { inputClass, mainButton } from "./styles";

type Draft = { answer: string; note: string };

/**
 * O-2: answer the finder's question (or type the name on the ID card) and send.
 * If the session ran out while typing, the sign-in sheet opens and the claim
 * sends itself afterwards with the same words (rule S1, draft kept).
 */
export function ClaimForm({
  shortId,
  isIdCard,
  question,
  finderName,
  attempt,
}: {
  shortId: string;
  isIdCard: boolean;
  question: string | null;
  finderName: string;
  attempt: 1 | 2;
}) {
  const [answer, setAnswer] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, startSending] = useTransition();

  function send(draft: Draft) {
    setError(null);
    startSending(async () => {
      const result = await sendClaim(shortId, draft.answer, draft.note);
      // On success the page refreshes into the claim's status view.
      if (!result.ok) setError(result.error);
    });
  }

  const { requireAccount, sheet } = useSignInSheet<Draft>({
    id: `claim-${shortId}`,
    onResume: send,
    onRestore: (draft) => {
      setAnswer(draft.answer);
      setNote(draft.note);
    },
  });

  const label = isIdCard ? "Type the full name on the card" : (question ?? "Describe one detail only the owner would know");
  const ready = answer.trim().length > 0 && !sending;

  return (
    <form
      className="mt-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready) return;
        void requireAccount({ reason: "to send your claim", draft: { answer, note } });
      }}
    >
      <div className="rounded-card border border-line bg-white p-4">
        <p className="text-small text-stone">
          {isIdCard ? `${finderName} will check it against the card.` : `${finderName} asks:`}
        </p>
        <label htmlFor="claim-answer" className="mt-1 block font-display text-h3 font-bold text-ink">
          {label}
        </label>
        <input
          id="claim-answer"
          name="answer"
          value={answer}
          onChange={(e) => setAnswer(e.target.value)}
          maxLength={ANSWER_MAX}
          autoComplete="off"
          required
          className={inputClass}
        />
        {attempt === 2 && (
          <p className="mt-2 text-small text-stone">Last try for this item. Give a different detail this time.</p>
        )}
      </div>

      <label htmlFor="claim-note" className="mt-4 block text-small font-bold text-ink">
        A short note for {finderName} <span className="font-normal text-stone">(optional)</span>
      </label>
      <textarea
        id="claim-note"
        name="note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={NOTE_MAX}
        rows={2}
        placeholder="When you lost it, or where you were"
        className={`${inputClass} resize-none`}
      />
      <p className="mt-1 text-small text-stone">No need to share your phone number.</p>

      <p aria-live="polite" className="mt-3 min-h-5 text-small font-bold text-alert">
        {error}
      </p>
      <button type="submit" disabled={!ready} className={`${mainButton} mt-1`}>
        <Send className="size-5" strokeWidth={2} aria-hidden="true" />
        {sending ? "Sending…" : "Send claim"}
      </button>
      {sheet}
    </form>
  );
}
