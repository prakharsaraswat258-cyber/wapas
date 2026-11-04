import Link from "next/link";

export type Chip = { label: string; href: string; selected: boolean };

// A horizontally scrolling row of filter chips (links, so filters live in the URL).
export function ChipRow({ label, chips }: { label: string; chips: Chip[] }) {
  return (
    <nav aria-label={label} className="-mx-side overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      <ul className="flex w-max gap-2 px-side py-1">
        {chips.map((chip) => (
          <li key={chip.href}>
            <Link
              href={chip.href}
              scroll={false}
              aria-current={chip.selected ? "true" : undefined}
              className={`inline-flex min-h-10 items-center rounded-pill border px-4 text-small whitespace-nowrap ${
                chip.selected ? "border-teal bg-teal font-bold text-white" : "border-line bg-white text-ink"
              }`}
            >
              {chip.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
