import Link from "next/link";

export const INDEPENDENCE_LINE =
  "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.";

// One short row of links, then the independence line. Each link appears once.
const links = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/desks", label: "Desks" },
  { href: "/looking-for", label: "Looking for" },
  { href: "/safety", label: "Safety" },
  { href: "/returners", label: "Returners" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function Footer() {
  return (
    <footer className="print:hidden mt-10 border-t border-line">
      <div className="mx-auto w-full max-w-[1200px] px-side pt-4 pb-8 lg:px-8">
        <ul className="flex flex-wrap gap-x-4">
          {links.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                className="inline-flex min-h-11 items-center text-small text-teal underline-offset-4 hover:underline lg:min-h-9"
              >
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-xsmall text-stone">{INDEPENDENCE_LINE}</p>
      </div>
    </footer>
  );
}
