import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { PostItLink } from "@/components/found/PostItLink";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";

export const metadata: Metadata = { title: "Me · Wapas" };

export default async function Page() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt
        title="Me"
        message="Sign in to see your posts and claims."
        reason="to see your posts and claims"
        finishing={Boolean(account)}
      />
    );
  }

  return (
    <section className="px-side pt-8 pb-12">
      <div className="flex items-start justify-between gap-3">
        <h1 className="font-display text-h1 font-bold text-ink">Hi, {account.profile!.first_name}</h1>
        <Link
          href="/me/settings"
          className="-mr-2 flex min-h-11 items-center gap-1.5 rounded-pill px-2 font-bold text-teal"
        >
          <Settings className="size-5" strokeWidth={1.75} aria-hidden="true" />
          Settings
        </Link>
      </div>
      <h2 className="mt-8 font-display text-h3 font-bold text-ink">Your posts and claims</h2>
      <p className="mt-1 text-stone">Nothing here yet.</p>
      <div className="mt-4">
        <PostItLink />
      </div>
    </section>
  );
}
