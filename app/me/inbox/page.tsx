import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { AlertsPrompt } from "@/components/alerts/AlertsPrompt";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { MarkInboxRead } from "@/components/inbox/MarkInboxRead";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { getInbox } from "@/lib/claims/data";
import { timeAgo } from "@/lib/format/time";

export const metadata: Metadata = { title: "Inbox · Wapas", robots: { index: false } };

// B-6 Inbox: every alert lands here, newest first (rule N1). Opening it marks
// everything read; new ones are shown with a dot this time round.
export default async function Page() {
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt
        title="Inbox"
        message="Sign in to see claims and updates."
        reason="to see your inbox"
        finishing={Boolean(account)}
      />
    );
  }

  const items = await getInbox(account.id);
  const now = new Date();
  const unread = items.filter((n) => !n.read_at).length;

  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Inbox</h1>
      <div className="mt-4 empty:hidden">
        <AlertsPrompt line="Turn on alerts so you don't miss a claim" />
      </div>
      {items.length === 0 ? (
        <p className="mt-2 text-stone">No updates yet.</p>
      ) : (
        <ul aria-label="Updates" className="mt-4 flex flex-col gap-2">
          {items.map((n) => (
            <li key={n.id}>
              <Link
                href={n.link}
                className={`flex items-start gap-3 rounded-card border bg-white p-3 ${n.read_at ? "border-line" : "border-teal"}`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-2 size-2.5 shrink-0 rounded-pill ${n.read_at ? "bg-transparent" : "bg-teal"}`}
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-bold text-ink">
                    {!n.read_at && <span className="sr-only">New: </span>}
                    {n.title}
                  </span>
                  <span className="text-ink">{n.body}</span>
                  <span className="mt-1 text-small text-stone">{timeAgo(n.created_at, now)}</span>
                </span>
                <ChevronRight className="mt-1 size-5 shrink-0 text-stone" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <MarkInboxRead unread={unread} newestShown={items[0]?.created_at ?? null} />
    </section>
  );
}
