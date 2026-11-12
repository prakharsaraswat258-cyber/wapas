"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Flag, X } from "lucide-react";
import { reportContent } from "@/app/safety/actions";
import {
  REPORT_ALREADY,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  REPORT_TARGET_NAME,
  type ReportReason,
  type ReportTarget,
} from "@/lib/safety/rules";

/**
 * B-5 Report sheet (rule A1): a bottom sheet on phones, a centred card on
 * wider screens. Pick a reason, add a note if you like, Send. The founder is
 * emailed straight away.
 */
export function ReportSheet({
  target,
  refId,
  onClose,
  onSent,
  onSignedOut,
}: {
  target: ReportTarget;
  /** The post's short id, or the message / claim id. */
  refId: string;
  onClose: () => void;
  /** After a new report is saved: the reason picked. */
  onSent?: (reason: ReportReason) => void;
  onSignedOut?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  function send(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) {
      setError("Pick a reason.");
      return;
    }
    setError(null);
    start(async () => {
      const result = await reportContent(target, refId, reason, note);
      if (result.signedOut) {
        onSignedOut?.();
        setError(result.error);
        return;
      }
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setDone(result.message);
      if (result.message !== REPORT_ALREADY) onSent?.(reason);
    });
  }

  const what = REPORT_TARGET_NAME[target];
  const length = note.trim().length;

  return (
    <dialog
      ref={dialog}
      aria-labelledby="report-heading"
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
          <h2 id="report-heading" className="flex items-center gap-2 font-display text-h2 font-bold text-ink">
            <Flag className="size-5 text-alert" strokeWidth={1.75} aria-hidden="true" />
            Report {what}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-pill text-stone"
          >
            <X className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {done ? (
          <div className="mt-3 flex flex-col gap-4">
            <p role="status" className="text-ink">
              {done}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="flex min-h-12 w-full items-center justify-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
            >
              Done
            </button>
          </div>
        ) : (
          <form onSubmit={send} noValidate>
            <p className="mt-1 text-stone">Only the founder sees reports. They look at every one within 24 hours.</p>
            <fieldset className="mt-4">
              <legend className="font-bold">What&apos;s wrong?</legend>
              <div className="mt-2 flex flex-col gap-2">
                {REPORT_REASONS.map((r) => (
                  <label
                    key={r.value}
                    className={`flex min-h-12 cursor-pointer items-center gap-3 rounded-card border-[1.5px] px-3 ${
                      reason === r.value ? "border-teal bg-paper" : "border-line bg-white"
                    }`}
                  >
                    <input
                      type="radio"
                      name="reason"
                      value={r.value}
                      checked={reason === r.value}
                      onChange={() => {
                        setReason(r.value);
                        setError(null);
                      }}
                      className="size-5 accent-teal"
                    />
                    <span>{r.label}</span>
                  </label>
                ))}
              </div>
            </fieldset>
            {reason === "scam" && (
              <p className="mt-3 text-small text-stone">Don&apos;t pay anyone. Returning things on Wapas is always free.</p>
            )}
            <label htmlFor="report-note" className="mt-4 block font-bold">
              Anything to add? <span className="font-normal text-stone">(optional)</span>
            </label>
            <textarea
              id="report-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              maxLength={REPORT_NOTE_MAX + 50}
              className="mt-2 w-full resize-none rounded-card border-[1.5px] border-line bg-white px-3 py-2.5 text-ink outline-none focus:border-teal"
            />
            {length > REPORT_NOTE_MAX - 50 && (
              <p className={`text-small ${length > REPORT_NOTE_MAX ? "font-bold text-alert" : "text-stone"}`}>
                {length} / {REPORT_NOTE_MAX}
              </p>
            )}
            <p aria-live="polite" className="mt-2 min-h-5 text-small font-bold text-alert">
              {error}
            </p>
            <button
              type="submit"
              disabled={pending || length > REPORT_NOTE_MAX}
              className="mt-2 flex min-h-12 w-full items-center justify-center rounded-pill bg-alert px-5 font-bold text-white disabled:opacity-60"
            >
              {pending ? "Sending…" : "Send report"}
            </button>
          </form>
        )}
      </div>
    </dialog>
  );
}
