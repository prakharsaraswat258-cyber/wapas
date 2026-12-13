"use client";

import { useRouter } from "next/navigation";
import { ChevronDown, MapPin } from "lucide-react";

export type BlockOption = { slug: string; label: string; href: string };

// With 60 blocks a chip row is too long: one compact dropdown instead. The
// phone's own picker is quick to scroll and search. The filter stays in the URL.
export function BlockFilter({
  options,
  allHref,
  selected,
  allLabel = "All blocks",
  label = "Filter by block",
}: {
  options: BlockOption[];
  allHref: string;
  selected: string | null;
  allLabel?: string;
  label?: string;
}) {
  const router = useRouter();
  return (
    <label
      className={`relative inline-flex min-h-10 max-w-full items-center gap-1.5 self-start rounded-pill border pr-9 pl-3 text-small has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-teal ${
        selected ? "border-teal bg-teal font-bold text-white" : "border-line bg-white text-ink"
      }`}
    >
      <MapPin className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
      <select
        aria-label={label}
        value={selected ?? ""}
        onChange={(e) => {
          const href = options.find((o) => o.slug === e.target.value)?.href ?? allHref;
          router.push(href, { scroll: false });
        }}
        className="min-w-0 cursor-pointer appearance-none truncate bg-transparent outline-none"
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.slug} value={o.slug}>
            {o.label}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 size-4" strokeWidth={1.75} aria-hidden="true" />
    </label>
  );
}
