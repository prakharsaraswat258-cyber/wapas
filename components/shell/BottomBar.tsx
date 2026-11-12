"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, CircleUser, Plus, Search } from "lucide-react";

// Column widths are proportional to label length so every label fits on one line at 390 px.
const sideItems = {
  found: { href: "/", label: "Found", Icon: Search, grow: "flex-[0.8]" },
  lost: { href: "/lost/new", label: "Lost something?", Icon: CircleHelp, grow: "flex-[1.15]" },
  me: { href: "/me", label: "Me", Icon: CircleUser, grow: "flex-[0.8]" },
};

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function SideLink({ item, pathname }: { item: (typeof sideItems)["found"]; pathname: string }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 w-full flex-col items-center justify-center gap-0.5 text-center ${
        active ? "font-bold text-teal" : "text-stone"
      }`}
    >
      <item.Icon className="size-6" strokeWidth={1.75} aria-hidden="true" />
      <span className="whitespace-nowrap text-[13px] leading-4">{item.label}</span>
    </Link>
  );
}

export function BottomBar() {
  const pathname = usePathname();
  const postActive = pathname.startsWith("/found/new");

  return (
    <nav
      aria-label="Main"
      className="print:hidden fixed inset-x-0 bottom-0 z-20 mx-auto w-full max-w-[480px] border-t border-line bg-white pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="flex h-bar items-stretch px-1">
        <li className={`flex ${sideItems.found.grow}`}>
          <SideLink item={sideItems.found} pathname={pathname} />
        </li>
        <li className="flex flex-[1.3] justify-center">
          <Link
            href="/found/new"
            aria-current={postActive ? "page" : undefined}
            className="flex min-w-0 flex-col items-center gap-[5px]"
          >
            <span className="-mt-5 flex size-14 items-center justify-center rounded-pill border-4 border-paper bg-lime text-ink">
              <Plus className="size-7" strokeWidth={2.25} aria-hidden="true" />
            </span>
            <span className="whitespace-nowrap text-[13px] font-bold leading-4 text-ink">
              I found something
            </span>
          </Link>
        </li>
        <li className={`flex ${sideItems.lost.grow}`}>
          <SideLink item={sideItems.lost} pathname={pathname} />
        </li>
        <li className={`flex ${sideItems.me.grow}`}>
          <SideLink item={sideItems.me} pathname={pathname} />
        </li>
      </ul>
    </nav>
  );
}
