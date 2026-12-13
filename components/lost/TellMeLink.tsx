import Link from "next/link";
import { BellRing } from "lucide-react";

/** Empty states: open O-1 with the block (and category) already picked. */
export function TellMeLink({ blockSlug, categorySlug }: { blockSlug: string; categorySlug?: string }) {
  const params = new URLSearchParams({ near: blockSlug, report: "1" });
  if (categorySlug) params.set("category", categorySlug);
  return (
    <Link
      href={`/lost/new?${params.toString()}#alert`}
      className="inline-flex min-h-11 items-center gap-2 self-start btn-lime rounded-pill bg-lime px-5 font-bold text-ink"
    >
      <BellRing className="size-5" strokeWidth={1.75} aria-hidden="true" />
      Tell me when something turns up
    </Link>
  );
}
