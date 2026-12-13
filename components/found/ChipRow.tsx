import Link from "next/link";
import { CategoryIcon } from "./CategoryIcon";

export type Chip = { label: string; href: string; selected: boolean; icon?: string };

// A horizontally scrolling row of filter chips (links, so filters live in the URL).
// The row fades at its right edge on phones, so it's clear there are more chips
// (Baymard: show that the list goes on). From 1024 px the chips wrap instead.
export function ChipRow({ label, chips }: { label: string; chips: Chip[] }) {
  return (
    <nav
      aria-label={label}
      className="-mx-side overflow-x-auto [mask-image:linear-gradient(to_right,black_calc(100%-32px),transparent)] [scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:[mask-image:none] [&::-webkit-scrollbar]:hidden"
    >
      <ul className="flex w-max gap-2 px-side py-1 lg:w-auto lg:flex-wrap lg:px-0">
        {chips.map((chip) => (
          <li key={chip.href}>
            <Link
              href={chip.href}
              scroll={false}
              aria-current={chip.selected ? "true" : undefined}
              className={`inline-flex min-h-10 items-center gap-1.5 rounded-pill border text-small whitespace-nowrap transition-colors duration-150 active:scale-[0.97] ${
                chip.icon ? "pr-4 pl-3" : "px-4"
              } ${
                chip.selected
                  ? "border-teal bg-teal font-bold text-white"
                  : "border-line bg-white text-ink hover:border-teal/40 hover:bg-teal-soft"
              }`}
            >
              {chip.icon && <CategoryIcon icon={chip.icon} className="size-4 shrink-0" />}
              {chip.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
