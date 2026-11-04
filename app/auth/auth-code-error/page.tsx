import type { Metadata } from "next";
import Link from "next/link";
import { safeNextPath } from "@/lib/auth/next-path";

export const metadata: Metadata = { title: "Sign-in didn't finish · Wapas" };

export default async function Page({ searchParams }: PageProps<"/auth/auth-code-error">) {
  const { next } = await searchParams;
  const back = safeNextPath(typeof next === "string" ? next : null);
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Sign-in didn&apos;t finish</h1>
      <p className="mt-2 text-stone">
        Google didn&apos;t hand you back to us properly. It usually works on the second go. Whatever you were doing is
        still saved on this phone.
      </p>
      <Link
        href={back}
        className="mt-6 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        Try again
      </Link>
    </section>
  );
}
