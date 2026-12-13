"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleUser } from "lucide-react";

const links = [
  { href: "/", label: "Found items" },
  { href: "/lost/new", label: "Lost something?" },
  { href: "/desks", label: "Desks" },
  { href: "/how-it-works", label: "How it works" },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" || pathname.startsWith("/item/") : pathname.startsWith(href);
}

/** Desktop only: the site's sections, in the header. Phones use the bottom bar. */
export function HeaderNav() {
  const pathname = usePathname();
  return (
    <nav aria-label="Site" className="hidden flex-1 lg:block">
      <ul className="flex items-center gap-1">
        {links.map((link) => {
          const active = isActive(pathname, link.href);
          return (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-10 items-center rounded-pill px-4 text-small font-bold transition-colors ${
                  active ? "bg-teal-soft text-teal" : "text-stone hover:bg-paper-deep hover:text-ink"
                }`}
              >
                {link.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Desktop only: Me sits next to the bell. */
export function MeLink() {
  const pathname = usePathname();
  const active = pathname.startsWith("/me") && !pathname.startsWith("/me/inbox");
  return (
    <Link
      href="/me"
      aria-current={active ? "page" : undefined}
      className={`hidden min-h-11 items-center gap-1.5 rounded-pill px-3 text-small font-bold transition-colors lg:inline-flex ${
        active ? "bg-teal-soft text-teal" : "text-stone hover:bg-paper-deep hover:text-ink"
      }`}
    >
      <CircleUser className="size-5" strokeWidth={1.75} aria-hidden="true" />
      Me
    </Link>
  );
}
