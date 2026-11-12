import type { Metadata } from "next";
import { AlertsSettings } from "@/components/alerts/AlertsSettings";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { DeleteAccount } from "@/components/me/DeleteAccount";
import { NameForm } from "@/components/me/NameForm";
import { ReturnersToggle } from "@/components/me/ReturnersToggle";
import { SignOutButton } from "@/components/me/SignOutButton";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Settings · Wapas" };

// B-4 Settings: display name, alerts, Returners list, sign out, delete my account.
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
  const [{ data: prefs }, { data: openChats }] = await Promise.all([
    supabase.from("profiles").select("email_on, on_returners_list").eq("id", account.id).maybeSingle(),
    supabase.rpc("my_open_chat_count"),
  ]);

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
        <ReturnersToggle on={prefs?.on_returners_list ?? false} />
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
      <div className="mt-8 border-t border-line pt-6">
        <h2 className="font-display text-h3 font-bold text-ink">Delete your account</h2>
        <p className="mt-1 text-small text-stone">Removes your posts, lost reports, claims, chats and points.</p>
        <div className="mt-3">
          <DeleteAccount openChats={typeof openChats === "number" ? openChats : 0} />
        </div>
      </div>
    </section>
  );
}
