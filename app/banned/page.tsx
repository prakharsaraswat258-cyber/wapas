import type { Metadata } from "next";
import { connection } from "next/server";

export const metadata: Metadata = { title: "Account blocked · Wapas", robots: { index: false } };

// The proxy signs banned users out when they land here (lib/supabase/proxy.ts).
export default async function Page() {
  // Read the contact at request time, so setting it on the host needs no rebuild.
  await connection();
  const email = process.env.GRIEVANCE_EMAIL;
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">This account can&apos;t use Wapas</h1>
      <p className="mt-2 text-ink">
        {email ? (
          <>
            If you think this is a mistake, email{" "}
            <a href={`mailto:${email}`} className="font-bold text-teal underline underline-offset-4">
              {email}
            </a>
            .
          </>
        ) : (
          "If you think this is a mistake, reply to any email Wapas has sent you."
        )}
      </p>
    </section>
  );
}
