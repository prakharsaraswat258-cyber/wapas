"use client";

import { useState } from "react";
import { useSignInSheet } from "@/components/auth/useSignInSheet";

export function SignInHarness() {
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState<string | null>(null);
  const { requireAccount, sheet } = useSignInSheet<string>({
    id: "dev-note",
    onRestore: setNote,
    onResume: setSaved,
  });

  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Sign-in test</h1>
      <p className="mt-2 text-stone">Dev only. Saving the note needs an account.</p>
      <label htmlFor="dev-note" className="mt-6 block font-bold">
        Note
      </label>
      <textarea
        id="dev-note"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={3}
        className="mt-2 w-full rounded-card border-[1.5px] border-line bg-white p-3 text-ink outline-none focus:border-teal"
      />
      <button
        type="button"
        onClick={() => void requireAccount({ reason: "to save this note", draft: note })}
        className="mt-4 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        Save note
      </button>
      {saved !== null && (
        <p role="status" className="mt-4 text-teal">
          Saved: {saved}
        </p>
      )}
      {sheet}
    </section>
  );
}
