import Link from "next/link";

export const INDEPENDENCE_LINE =
  "Made by an LPU student. Not affiliated with or endorsed by Lovely Professional University.";

const links = [
  { href: "/how-it-works", label: "How it works" },
  { href: "/desks", label: "Desks" },
  { href: "/safety", label: "Safety" },
  { href: "/returners", label: "Returners" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
  { href: "/terms", label: "Terms" },
];

export function Footer() {
  return (
    <footer className="print:hidden border-t border-line px-side pt-6 pb-8">
      <ul className="flex flex-wrap gap-x-5 gap-y-1">
        {links.map((link) => (
          <li key={link.href}>
            <Link
              href={link.href}
              className="inline-flex min-h-11 items-center text-small text-teal underline-offset-4 hover:underline"
            >
              {link.label}
            </Link>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-small text-stone">{INDEPENDENCE_LINE}</p>
    </footer>
  );
}
