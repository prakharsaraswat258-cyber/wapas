"use client";

import { useActionState } from "react";
import { updateFirstName, type SettingsState } from "@/app/auth/actions";
import { FIRST_NAME_MAX } from "@/lib/auth/profile";

const initial: SettingsState = { message: null, error: null };

export function NameForm({ firstName }: { firstName: string }) {
  const [state, action, pending] = useActionState(updateFirstName, initial);
  return (
    <form action={action}>
      <label htmlFor="settings-name" className="block font-bold">
        Display name
      </label>
      <p id="settings-name-hint" className="text-small text-stone">
        Your first name. It&apos;s what people see instead of your email.
      </p>
      <input
        id="settings-name"
        name="first_name"
        defaultValue={firstName}
        autoComplete="given-name"
        maxLength={FIRST_NAME_MAX}
        required
        aria-describedby="settings-name-hint"
        className="mt-2 h-12 w-full rounded-card border-[1.5px] border-line bg-white px-4 text-ink outline-none focus:border-teal"
      />
      <p aria-live="polite" className="min-h-5 text-small">
        {state.error && <span className="font-bold text-alert">{state.error}</span>}
        {state.message && <span className="text-teal">{state.message}</span>}
      </p>
      <button
        type="submit"
        disabled={pending}
        className="mt-2 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal disabled:opacity-60"
      >
        {pending ? "Saving…" : "Save name"}
      </button>
    </form>
  );
}
