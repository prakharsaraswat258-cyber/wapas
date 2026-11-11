import type { Metadata } from "next";
import { AlertsSettings } from "@/components/alerts/AlertsSettings";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { NameForm } from "@/components/me/NameForm";
import { SignOutButton } from "@/components/me/SignOutButton";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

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

  const supabase = await createClient();
  const { data: prefs } = await supabase.from("profiles").select("email_on").eq("id", account.id).maybeSingle();

  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Settings</h1>
      <div className="mt-6">
        <NameForm firstName={account.profile!.first_name!} />
      </div>
      <div className="mt-8 border-t border-line pt-6">
        <AlertsSettings emailOn={prefs?.email_on ?? true} />
      </div>
      <div className="mt-8 border-t border-line pt-6">
        {account.email && (
          <p className="text-stone">
            Signed in as <span className="break-all text-ink">{account.email}</span>. Only you see this.
          </p>
        )}
        <div className="mt-4">
          <SignOutButton />
        </div>
      </div>
    </section>
  );
}
