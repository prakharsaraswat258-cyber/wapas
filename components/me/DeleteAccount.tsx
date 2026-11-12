"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Trash2, X } from "lucide-react";
import { deleteAccount } from "@/app/me/settings/actions";
import { DELETE_WORD, deleteConfirmed } from "@/lib/safety/rules";

/** P3: "Delete my account", with a confirmation sheet that needs the word typed. */
export function DeleteAccount({ openChats }: { openChats: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 items-center gap-2 rounded-pill border-[1.5px] border-alert bg-white px-5 font-bold text-alert"
      >
        <Trash2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
        Delete my account
      </button>
      {open && <DeleteSheet openChats={openChats} onClose={() => setOpen(false)} />}
    </>
  );
}

function DeleteSheet({ openChats, onClose }: { openChats: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const el = dialog.current;
    if (el && !el.open) el.showModal();
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!deleteConfirmed(typed)) {
      setError(`Type "${DELETE_WORD}" to confirm.`);
      return;
    }
    setError(null);
    start(async () => {
      // On success the action sends the browser to /account-deleted.
      const result = await deleteAccount(typed);
      if (result && !result.ok) setError(result.error);
    });
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="delete-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!pending) onClose();
      }}
      onClick={(e) => e.target === e.currentTarget && !pending && onClose()}
      className="fixed inset-x-0 top-auto bottom-0 m-0 mx-auto max-h-[92dvh] w-full max-w-[480px] overflow-y-auto rounded-t-card bg-white p-0 text-ink shadow-sheet backdrop:bg-ink/40 md:inset-y-0 md:my-auto md:h-fit md:max-w-[420px] md:rounded-card"
    >
      <form onSubmit={submit} noValidate className="px-side pt-3 pb-[calc(24px+env(safe-area-inset-bottom))] md:px-6 md:pt-6 md:pb-6">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-pill bg-line md:hidden" />
        <div className="flex items-start justify-between gap-3">
          <h2 id="delete-heading" className="font-display text-h2 font-bold text-ink">
            Delete your account?
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={pending}
            aria-label="Close"
            className="-mt-2 -mr-2 flex size-11 shrink-0 items-center justify-center rounded-pill text-stone"
          >
            <X className="size-6" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <p className="mt-2 text-ink">This can&apos;t be undone. These go for good:</p>
        <ul className="mt-2 list-disc pl-6 text-ink">
          <li>your posts and their photos</li>
          <li>your lost reports</li>
          <li>your claims and chats</li>
          <li>your points and badges</li>
        </ul>
        <p className="mt-2 text-small text-stone">
          Things you returned still count in the campus total, with no name on them.
        </p>
        {openChats > 0 && (
          <p className="mt-3 rounded-card border-[1.5px] border-alert px-3 py-2 text-ink">
            You have {openChats === 1 ? "an open chat" : `${openChats} open chats`}. The other person will be told the
            chat has closed.
          </p>
        )}
        <label htmlFor="delete-word" className="mt-4 block font-bold">
          Type &ldquo;{DELETE_WORD}&rdquo; to confirm
        </label>
        <input
          id="delete-word"
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setError(null);
          }}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="mt-2 min-h-12 w-full rounded-card border-[1.5px] border-line bg-white px-3 py-2.5 text-ink outline-none focus:border-alert"
        />
        <p aria-live="polite" className="mt-2 min-h-5 text-small font-bold text-alert">
          {error}
        </p>
        <button
          type="submit"
          disabled={pending || !deleteConfirmed(typed)}
          className="mt-2 flex min-h-12 w-full items-center justify-center rounded-pill bg-alert px-5 font-bold text-white disabled:opacity-50"
        >
          {pending ? "Deleting…" : "Delete my account"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={pending}
          className="mt-2 flex min-h-11 w-full items-center justify-center font-bold text-teal"
        >
          Keep my account
        </button>
      </form>
    </dialog>
  );
}
