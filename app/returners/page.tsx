import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { ReturnersList } from "@/components/returns/ReturnersList";
import { monthLabel } from "@/lib/format/time";
import { getReturners } from "@/lib/returns/data";

export const metadata: Metadata = {
  title: "Returners · Wapas",
  description: "This month's finders who got something back to its owner.",
};

// R4: opted-in finders with at least one owner-confirmed return this month.
// Read fresh on every visit, so turning the setting off, deleting an account
// or removing a fake return shows at once.
export default async function ReturnersPage() {
  const now = new Date();
  const { thisMonth, lastMonth } = await getReturners();
  const thisLabel = monthLabel(now);
  const lastLabel = monthLabel(now, 1);

  return (
    <section className="px-side pt-6 pb-10">
      <h1 className="font-display text-h1 font-bold text-ink">Returners</h1>
      <p className="mt-2 text-stone">
        People who found something and got it back to its owner. Every return here was confirmed by the owner. Thank
        you.
      </p>

      <h2 className="mt-8 font-display text-h2 font-bold text-ink">{thisLabel}</h2>
      {thisMonth.length === 0 ? (
        <div className="mt-3 flex flex-col gap-4">
          <p className="text-stone">No returners yet this month. Found something? Post it in a minute.</p>
          <Link
            href="/found/new"
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
          >
            <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
            Post a found item
          </Link>
        </div>
      ) : (
        <ReturnersList label={`Returners in ${thisLabel}`} returners={thisMonth} />
      )}

      {lastMonth.length > 0 && (
        <>
          <h2 className="mt-8 font-display text-h2 font-bold text-ink">{lastLabel}</h2>
          <ReturnersList label={`Returners in ${lastLabel}`} returners={lastMonth} />
        </>
      )}

      <p className="mt-8 text-small text-stone">
        Only people who chose to be listed show here, by first name. Want to be on it? Turn on &quot;Show me on the
        Returners list&quot; in{" "}
        <Link href="/me/settings" className="text-teal underline underline-offset-4">
          Settings
        </Link>
        .
      </p>
    </section>
  );
}
