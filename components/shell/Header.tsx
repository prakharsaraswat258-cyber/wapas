import Link from "next/link";
import { Plus } from "lucide-react";
import { InboxBell } from "@/components/inbox/InboxBell";
import { HeaderNav, MeLink } from "./HeaderNav";
import { TagIcon } from "./TagIcon";

// Phone: the wordmark and the inbox bell (the bottom bar does the rest).
// Desktop (1024 px and up): the bottom bar goes away and the header carries the
// navigation, with the one lime action on the right.
export function Header() {
  return (
    <header className="print:hidden sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur-md supports-[not(backdrop-filter:blur(1px))]:bg-paper">
      <div className="mx-auto flex h-14 w-full max-w-[1200px] items-center justify-between gap-6 px-side lg:h-16 lg:px-8">
        <Link
          href="/"
          className="group -ml-1 flex min-h-11 items-center gap-1.5 rounded-card px-1 text-teal"
        >
          <TagIcon className="size-7 -rotate-12 transition-transform duration-300 ease-out group-hover:-rotate-[20deg]" />
          <span className="font-display text-h1 font-bold tracking-[-0.03em]">wapas</span>
        </Link>
        <HeaderNav />
        <div className="flex items-center gap-1 lg:gap-2">
          <InboxBell />
          <MeLink />
          <Link
            href="/found/new"
            className="btn-lime hidden min-h-11 items-center gap-2 rounded-pill bg-lime px-5 font-bold text-ink lg:inline-flex"
          >
            <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
            I found something
          </Link>
        </div>
      </div>
    </header>
  );
}
