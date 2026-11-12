import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Account deleted · Wapas", robots: { index: false } };

// Where "Delete my account" lands (P3). Signed out on every device by then.
export default function Page() {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Your account is deleted</h1>
      <p className="mt-2 text-ink">
        Your posts, lost reports, claims, chats and points are gone. Thanks for being part of Wapas.
      </p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        See found items
      </Link>
    </section>
  );
}
