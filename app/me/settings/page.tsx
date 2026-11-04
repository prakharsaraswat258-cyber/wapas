import type { Metadata } from "next";
import { signOut } from "@/app/auth/actions";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { NameForm } from "@/components/me/NameForm";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";

export const metadata: Metadata = { title: "Settings · Wapas" };

export default async function Page() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt
        title="Settings"
        message="Sign in to change your settings."
        reason="to change your settings"
        finishing={Boolean(account)}
      />
    );
  }

  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Settings</h1>
      <div className="mt-6">
        <NameForm firstName={account.profile!.first_name!} />
      </div>
      <div className="mt-8 border-t border-line pt-6">
        {account.email && (
          <p className="text-stone">
            Signed in as <span className="break-all text-ink">{account.email}</span>. Only you see this.
          </p>
        )}
        <form action={signOut} className="mt-4">
          <button
            type="submit"
            className="inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
          >
            Sign out
          </button>
        </form>
      </div>
    </section>
  );
}
