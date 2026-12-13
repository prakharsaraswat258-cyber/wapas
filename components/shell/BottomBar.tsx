"use client";

import Link, { useLinkStatus } from "next/link";
import { usePathname } from "next/navigation";
import { CircleHelp, CircleUser, Plus, Search, type LucideIcon } from "lucide-react";

// Column widths are proportional to label length so every label fits on one line at 390 px.
const sideItems = {
  found: { href: "/", label: "Found", Icon: Search, grow: "flex-[0.8]" },
  lost: { href: "/lost/new", label: "Lost something?", Icon: CircleHelp, grow: "flex-[1.15]" },
  me: { href: "/me", label: "Me", Icon: CircleUser, grow: "flex-[0.8]" },
};

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/" || pathname.startsWith("/item/");
  if (href === "/me") return pathname.startsWith("/me") && !pathname.startsWith("/me/inbox");
  return pathname.startsWith(href);
}

/** The icon with its pill. The pill shows the current tab, and pulses while a tapped tab loads. */
function TabIcon({ Icon, active }: { Icon: LucideIcon; active: boolean }) {
  const { pending } = useLinkStatus();
  return (
    <span
      className={`flex h-8 w-14 items-center justify-center rounded-pill transition-colors duration-200 ${
        active ? "bg-teal-soft" : pending ? "bg-paper-deep motion-safe:animate-pulse" : "bg-transparent"
      }`}
    >
      <Icon className="size-6" strokeWidth={active ? 2 : 1.75} aria-hidden="true" />
    </span>
  );
}

function SideLink({ item, pathname }: { item: (typeof sideItems)["found"]; pathname: string }) {
  const active = isActive(pathname, item.href);
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={`flex min-h-11 w-full flex-col items-center justify-center gap-0.5 text-center transition-colors active:scale-95 motion-safe:transition-transform ${
        active ? "font-bold text-teal" : "text-stone hover:text-ink"
      }`}
    >
      <TabIcon Icon={item.Icon} active={active} />
      <span className="whitespace-nowrap text-[13px] leading-4">{item.label}</span>
    </Link>
  );
}

function PostButton() {
  const { pending } = useLinkStatus();
  return (
    <span
      className={`-mt-6 flex size-14 items-center justify-center rounded-pill border-4 border-white bg-lime text-ink shadow-fab transition-transform duration-200 group-hover:bg-lime-deep group-active:scale-95 ${
        pending ? "motion-safe:animate-pulse" : ""
      }`}
    >
      <Plus className="size-7 transition-transform duration-300 group-hover:rotate-90" strokeWidth={2.25} aria-hidden="true" />
    </span>
  );
}

// Phone and tablet only. From 1024 px the header carries the navigation.
export function BottomBar() {
  const pathname = usePathname();
  const postActive = pathname.startsWith("/found/new");

  return (
    <nav
      aria-label="Main"
      className="print:hidden fixed inset-x-0 bottom-0 z-30 border-t border-line/80 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto flex h-bar w-full max-w-[480px] items-stretch px-1">
        <li className={`flex ${sideItems.found.grow}`}>
          <SideLink item={sideItems.found} pathname={pathname} />
        </li>
        <li className="flex flex-[1.3] justify-center">
          <Link
            href="/found/new"
            aria-current={postActive ? "page" : undefined}
            className="group flex min-w-0 flex-col items-center gap-[5px]"
          >
            <PostButton />
            <span className="whitespace-nowrap text-[13px] font-bold leading-4 text-ink">I found something</span>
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
