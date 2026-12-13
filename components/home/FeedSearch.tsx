import { Search } from "lucide-react";
import { SEARCH_MAX } from "@/lib/found/words";

// A plain GET form: works before any script loads, and the search stays in the
// URL with the block and category filters.
export function FeedSearch({ query, block, category }: { query: string; block?: string; category?: string }) {
  return (
    <form action="/" role="search" className="relative">
      {block && <input type="hidden" name="block" value={block} />}
      {category && <input type="hidden" name="category" value={category} />}
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-stone"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <input
        type="search"
        name="q"
        defaultValue={query}
        maxLength={SEARCH_MAX}
        aria-label="Search found items"
        placeholder="Search: bottle, charger, jacket…"
        autoComplete="off"
        enterKeyHint="search"
        className="min-h-12 w-full rounded-pill border-[1.5px] border-line bg-white pr-3 pl-10 text-ink outline-none placeholder:text-stone focus:border-teal"
      />
    </form>
  );
}
