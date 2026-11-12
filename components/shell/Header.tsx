import Link from "next/link";
import { InboxBell } from "@/components/inbox/InboxBell";
import { TagIcon } from "./TagIcon";

export function Header() {
  return (
    <header className="print:hidden sticky top-0 z-10 flex h-14 items-center justify-between border-b border-line bg-paper px-side">
      <Link
        href="/"
        className="-ml-1 flex min-h-11 items-center gap-1.5 rounded-card px-1 text-teal"
      >
        <TagIcon className="size-7 -rotate-12" />
        <span className="font-display text-h1 font-bold tracking-[-0.03em]">
          wapas
        </span>
      </Link>
      <InboxBell />
    </header>
  );
}
