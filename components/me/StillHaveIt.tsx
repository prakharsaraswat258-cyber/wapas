"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { closeFoundPost, dropAtDesk, keepFoundPost, type EditState } from "@/app/me/actions";
import { mainButton, secondaryButton } from "@/components/claims/styles";

const initial: EditState = { message: null, error: null };

/** E1 day-7 / day-30 answers: keep it up 7 more days, I dropped it at [desk], or close. */
export function StillHaveIt({ postId, deskName }: { postId: string; deskName: string | null }) {
  const [state, setState] = useState<EditState>(initial);
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const done = Boolean(state.message);

  function run(action: () => Promise<EditState>) {
    startTransition(async () => {
      const result = await action().catch(() => ({ message: null, error: "No connection. Try again." }));
      setState(result);
      // The page above (feed date, status) reflects the answer straight away.
      if (result.message) router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {!done && (
        <>
          <button type="button" disabled={pending} onClick={() => run(() => keepFoundPost(postId))} className={mainButton}>
            Keep it 7 more days
          </button>
          {deskName && (
            <button type="button" disabled={pending} onClick={() => run(() => dropAtDesk(postId))} className={secondaryButton}>
              I dropped it at {deskName}
            </button>
          )}
          <button
            type="button"
            disabled={pending}
            onClick={() => run(() => closeFoundPost(postId, "no_longer_have"))}
            className={secondaryButton}
          >
            Close the post
          </button>
        </>
      )}
      <p aria-live="polite" className="min-h-5">
        {state.error && <span className="text-small font-bold text-alert">{state.error}</span>}
        {state.message && <span className="font-bold text-teal">{state.message}</span>}
      </p>
    </div>
  );
}
