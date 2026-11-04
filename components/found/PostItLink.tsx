import Link from "next/link";
import { Plus } from "lucide-react";

// The "Found something? Post it in a minute." prompt used in empty states.
export function PostItLink() {
  return (
    <div className="rounded-card border border-line bg-white p-4">
      <p className="font-display text-h3 font-bold text-ink">Found something?</p>
      <p className="mt-1 text-stone">Post it in a minute.</p>
      <Link
        href="/found/new"
        className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
        Post a found item
      </Link>
    </div>
  );
}
