import Link from "next/link";

export const INDEPENDENCE_LINE =
  "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.";

// The pages about Wapas itself. They used to sit in a footer on every page;
// now they live in one place, at the end of Me.
const links = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/safety", label: "Safety" },
  { href: "/looking-for", label: "Looking for" },
  { href: "/returners", label: "Returners" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function MoreLinks() {
  return (
    <nav aria-label="About Wapas" className="print:hidden mt-10 border-t border-line pt-4">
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
    </nav>
  );
}
