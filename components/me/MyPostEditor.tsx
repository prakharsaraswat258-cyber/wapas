"use client";

import { useActionState, useState, useTransition } from "react";
import { closeFoundPost, deleteFoundPost, editFoundPost, type CloseReason, type EditState } from "@/app/me/actions";
import { ANSWER_MAX, QUESTION_MAX, ROOM_SPOT_MAX, type Handover } from "@/lib/found/post-rules";

const initial: EditState = { message: null, error: null };

const inputClass =
  "mt-2 min-h-12 w-full rounded-card border-[1.5px] border-line bg-white px-3 text-ink outline-none focus:border-teal";
const secondary =
  "inline-flex min-h-11 items-center justify-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal disabled:opacity-60";

/** Edit, close or delete one of my open posts (F31). */
export function MyPostEditor({
  postId,
  status,
  roomSpot,
  deskName,
  needsQuestionToKeep,
}: {
  postId: string;
  status: Handover;
  roomSpot: string;
  /** The block's nearest listed desk; null hides "Left at a desk". */
  deskName: string | null;
  /** Moving to "I have it" needs a hidden question (none yet, not an ID card). */
  needsQuestionToKeep: boolean;
}) {
  const [state, action, saving] = useActionState(editFoundPost, initial);
  const [choice, setChoice] = useState<Handover>(status);
  const [closing, setClosing] = useState(false);
  const [other, setOther] = useState<EditState>(initial);
  const [pending, startTransition] = useTransition();

  const options: { value: Handover; label: string }[] = [
    { value: "with_finder", label: "I have it" },
    ...(deskName ? [{ value: "at_desk" as const, label: `Left at ${deskName}` }] : []),
    { value: "left_in_place", label: "Left it where I found it" },
  ];

  function close(reason: CloseReason) {
    startTransition(async () => setOther(await closeFoundPost(postId, reason)));
  }

  return (
    <div className="flex flex-col gap-8">
      <form action={action} className="rounded-card border border-line bg-white p-4">
        <h2 className="font-display text-h3 font-bold text-ink">Edit</h2>
        <input type="hidden" name="id" value={postId} />
        <label htmlFor="edit-room" className="mt-3 block text-small font-bold text-ink">
          Room or spot <span className="font-normal text-stone">(optional)</span>
        </label>
        <input id="edit-room" name="room_spot" defaultValue={roomSpot} maxLength={ROOM_SPOT_MAX} className={inputClass} />

        <fieldset className="mt-4">
          <legend className="text-small font-bold text-ink">Where it is now</legend>
          <div className="mt-2 flex flex-col gap-2">
            {options.map((o) => (
              <label
                key={o.value}
                className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-card border-[1.5px] px-3 has-focus-visible:outline-2 has-focus-visible:outline-teal ${
                  choice === o.value ? "border-teal font-bold" : "border-line"
                }`}
              >
                <input
                  type="radio"
                  name="status"
                  value={o.value}
                  checked={choice === o.value}
                  onChange={() => setChoice(o.value)}
                  className="size-5 accent-teal"
                />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>

        {choice === "with_finder" && needsQuestionToKeep && (
          <div className="mt-4">
            <label htmlFor="edit-question" className="block text-small font-bold text-ink">
              Ask the owner something only they&apos;d know
            </label>
            <input id="edit-question" name="question" maxLength={QUESTION_MAX} required className={inputClass} />
            <label htmlFor="edit-answer" className="mt-3 block text-small font-bold text-ink">
              Their answer should be
            </label>
            <input id="edit-answer" name="answer" maxLength={ANSWER_MAX} required className={inputClass} />
          </div>
        )}

        <p aria-live="polite" className="mt-2 min-h-5 text-small">
          {state.error && <span className="font-bold text-alert">{state.error}</span>}
          {state.message && <span className="text-teal">{state.message}</span>}
        </p>
        <button type="submit" disabled={saving} className={`${secondary} mt-2`}>
          {saving ? "Saving…" : "Save changes"}
        </button>
      </form>

      <section aria-labelledby="close-heading">
        <h2 id="close-heading" className="font-display text-h3 font-bold text-ink">
          Close this post
        </h2>
        <p className="mt-1 text-small text-stone">It leaves the feed. Closing never counts as a return.</p>
        {!closing ? (
          <button type="button" onClick={() => setClosing(true)} className={`${secondary} mt-3`}>
            Close it
          </button>
        ) : (
          <div className="mt-3 flex flex-col gap-2">
            <button type="button" disabled={pending} onClick={() => close("returned_another_way")} className={secondary}>
              I gave it back another way
            </button>
            <button type="button" disabled={pending} onClick={() => close("no_longer_have")} className={secondary}>
              No longer have it
            </button>
            <button type="button" onClick={() => setClosing(false)} className="min-h-11 text-small text-teal underline underline-offset-4">
              Keep it open
            </button>
          </div>
        )}
      </section>

      <DeletePost postId={postId} />

      <p aria-live="polite" className="min-h-5 text-small">
        {other.error && <span className="font-bold text-alert">{other.error}</span>}
        {other.message && <span className="text-teal">{other.message}</span>}
      </p>
    </div>
  );
}

/** Delete for good (F31). On success the action sends the finder back to Me. */
export function DeletePost({ postId }: { postId: string }) {
  const [deleting, setDeleting] = useState(false);
  const [state, setState] = useState<EditState>(initial);
  const [pending, startTransition] = useTransition();

  return (
    <section aria-labelledby="delete-heading">
      <h2 id="delete-heading" className="font-display text-h3 font-bold text-ink">
        Delete this post
      </h2>
      <p className="mt-1 text-small text-stone">Removes the post and its photo for good.</p>
      {!deleting ? (
        <button
          type="button"
          onClick={() => setDeleting(true)}
          className="mt-3 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-alert bg-white px-5 font-bold text-alert"
        >
          Delete
        </button>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={pending}
            onClick={() => startTransition(async () => setState(await deleteFoundPost(postId)))}
            className="inline-flex min-h-11 items-center rounded-pill bg-alert px-5 font-bold text-white disabled:opacity-60"
          >
            Yes, delete it
          </button>
          <button type="button" onClick={() => setDeleting(false)} className="min-h-11 text-small text-teal underline underline-offset-4">
            Cancel
          </button>
        </div>
      )}
      {state.error && (
        <p role="alert" className="mt-2 text-small font-bold text-alert">
          {state.error}
        </p>
      )}
    </section>
  );
}
