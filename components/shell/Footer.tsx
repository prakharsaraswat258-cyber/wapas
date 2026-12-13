import Link from "next/link";
import { TagIcon } from "./TagIcon";

export const INDEPENDENCE_LINE =
  "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.";

// Two groups: using Wapas, and the small print. Each link appears once.
const groups = [
  {
    title: "Use Wapas",
    links: [
      { href: "/how-it-works", label: "How it works" },
      { href: "/desks", label: "Desks" },
      { href: "/safety", label: "Safety" },
      { href: "/returners", label: "Returners" },
    ],
  },
  {
    title: "The small print",
    links: [
      { href: "/about", label: "About" },
      { href: "/privacy", label: "Privacy" },
      { href: "/terms", label: "Terms" },
    ],
  },
];

export function Footer() {
  return (
    <footer className="print:hidden mt-8 border-t border-line bg-paper-deep/60">
      <div className="mx-auto grid w-full max-w-[1200px] gap-8 px-side pt-8 pb-10 md:grid-cols-[1.4fr_1fr_1fr] lg:px-8 lg:pt-12">
        <div>
          <p className="flex items-center gap-1.5 text-teal">
            <TagIcon className="size-6 -rotate-12" />
            <span className="font-display text-h2 font-bold tracking-[-0.03em]">wapas</span>
          </p>
          <p className="mt-2 max-w-[32ch] text-small text-stone">
            Found something on campus? Post it in a minute. Lost something? Look here first.
          </p>
        </div>
        {groups.map((group) => (
          <div key={group.title}>
            <p className="eyebrow">{group.title}</p>
            <ul className="mt-2 grid grid-cols-2 gap-x-4 md:grid-cols-1">
              {group.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="inline-flex min-h-11 items-center text-small text-teal underline-offset-4 transition-colors hover:text-teal-deep hover:underline lg:min-h-9"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
        <p className="border-t border-line pt-4 text-small text-stone md:col-span-3">{INDEPENDENCE_LINE}</p>
      </div>
    </footer>
  );
}
