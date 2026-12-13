import Link from "next/link";
import { Suspense } from "react";
import { BlockDesks } from "@/components/found/BlockDesks";
import { ChipRow } from "@/components/found/ChipRow";
import { BlockFilter } from "@/components/home/BlockFilter";
import { FeedSearch } from "@/components/home/FeedSearch";
import { FoundCard } from "@/components/found/FoundCard";
import { OlderPosts } from "@/components/found/OlderPosts";
import { TellMeLink } from "@/components/lost/TellMeLink";
import { HomeHero } from "@/components/home/HomeHero";
import { CardGridSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";
import { getOlderPosts, getRecentFeed, getReferenceData, type Block, type Category, type Desk } from "@/lib/found/data";
import { getReturnCount } from "@/lib/returns/data";
import { returnCountLine } from "@/lib/returns/rules";
import { searchFilters, searchWords } from "@/lib/found/words";
import { Plus, SearchX, X } from "lucide-react";
import { ViewTransition } from "react";

function param(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function feedHref(filters: { block?: string; category?: string; q?: string }) {
  const params = new URLSearchParams();
  if (filters.block) params.set("block", filters.block);
  if (filters.category) params.set("category", filters.category);
  if (filters.q) params.set("q", filters.q);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const now = new Date();

  // One stage for everything the top of the page needs; the feed streams in below.
  const [{ blocks, categories, desks }, returnCount] = await Promise.all([getReferenceData(), getReturnCount()]);
  const block = blocks.find((b) => b.slug === param(params.block));
  const category = categories.find((c) => c.slug === param(params.category));
  const countLine = returnCountLine(returnCount ?? 0);
  const words = searchWords(param(params.q));
  // The search as it's used: only the words that count, so the URL and the
  // summary say the same thing.
  const q = words.join(" ");

  const blockOptions = blocks.map((b) => ({
    slug: b.slug,
    label: b.name,
    href: feedHref({ block: b.slug, category: category?.slug, q }),
  }));
  const categoryChips = [
    {
      label: "Everything",
      href: feedHref({ block: block?.slug, q }),
      selected: !category,
    },
    ...categories.map((c) => ({
      label: c.name,
      icon: c.icon,
      href: feedHref({ block: block?.slug, category: c.slug, q }),
      selected: c.id === category?.id,
    })),
  ];

  return (
    <div data-wide className="px-side pt-5 pb-6 lg:px-8 lg:pt-10">
      <HomeHero countLine={countLine} />

      <section aria-label="Found on campus" className="mt-5 min-w-0 lg:mt-8">
        <div className="flex flex-col gap-2">
          <FeedSearch query={q} block={block?.slug} category={category?.slug} />
          <BlockFilter
            options={blockOptions}
            allHref={feedHref({ category: category?.slug, q })}
            selected={block?.slug ?? null}
          />
          <ChipRow label="Filter by category" chips={categoryChips} />
        </div>

        <Suspense
          key={`${block?.id ?? ""}|${category?.id ?? ""}|${q}`}
          fallback={
            <ViewTransition exit="slide-down" default="none">
              <FeedSkeleton />
            </ViewTransition>
          }
        >
          <ViewTransition enter="slide-up" default="none">
            <Feed
              block={block}
              category={category}
              q={q}
              search={searchFilters(words, categories)}
              blocks={blocks}
              categories={categories}
              desks={desks}
              now={now}
            />
          </ViewTransition>
        </Suspense>
      </section>
    </div>
  );
}

function FeedSkeleton() {
  return (
    <SkeletonRegion label="Loading found items" className="mt-5">
      <CardGridSkeleton />
    </SkeletonRegion>
  );
}

async function Feed({
  block,
  category,
  q,
  search,
  blocks,
  categories,
  desks,
  now,
}: {
  block: Block | undefined;
  category: Category | undefined;
  q: string;
  search: string[];
  blocks: Block[];
  categories: Category[];
  desks: Desk[];
  now: Date;
}) {
  const filters = { blockId: block?.id, categoryId: category?.id, search };
  const [posts, older] = await Promise.all([
    getRecentFeed(now, filters),
    // D4: open posts that left the 7-day feed still show, below the new ones.
    // Without them a quiet week leaves the home page empty while items wait.
    getOlderPosts(now, filters),
  ]);

  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const deskById = new Map(desks.map((d) => [d.id, d]));

  // "Something else" reads badly as "No something else", so it gets its own words.
  const emptyWhat = !category ? "found items" : category.slug === "other" ? "other items" : category.name.toLowerCase();

  const visible = posts.filter((p) => blockById.has(p.block_id) && categoryById.has(p.category_id));
  const olderVisible = older.filter((p) => blockById.has(p.block_id) && categoryById.has(p.category_id));
  const filtered = Boolean(block || category || q);

  // A quiet week with nothing filtered: no "nothing here" card over a page of
  // items still waiting for their owners, just those items.
  if (visible.length === 0 && !filtered && olderVisible.length > 0) {
    return (
      <>
        <h1 className="mt-5 font-display text-h3 font-bold text-ink">Still waiting for their owners</h1>
        <p className="mt-1 text-small text-stone">
          Nothing new in the last 7 days. These were found earlier and may have moved, so open one to see where it is
          now.
        </p>
        <OlderPosts posts={olderVisible} blocks={blockById} categories={categoryById} desks={deskById} now={now} title="" />
      </>
    );
  }

  return visible.length > 0 ? (
    <>
      <h1 className="sr-only">
        {category ? category.name : "Found items"}
        {q ? ` matching “${q}”` : ""}
        {block ? ` in ${block.name}` : ""}, last 7 days
      </h1>
      <FeedSummary count={visible.length} block={block} category={category} q={q} />
      <ul aria-label="Found items" className="mt-3 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((post, i) => (
          <li key={post.short_id}>
            <FoundCard
              post={post}
              block={blockById.get(post.block_id)!}
              category={categoryById.get(post.category_id)!}
              desk={post.desk_id ? (deskById.get(post.desk_id) ?? null) : null}
              now={now}
              priority={i < 4}
            />
          </li>
        ))}
      </ul>
      <OlderPosts posts={older} blocks={blockById} categories={categoryById} desks={deskById} now={now} />
    </>
  ) : (
    <>
      <div className="mt-6 flex flex-col items-start gap-3 rounded-card border border-line bg-white p-5">
        <span className="flex size-11 items-center justify-center rounded-pill bg-paper-deep text-stone">
          <SearchX className="size-5" strokeWidth={1.75} aria-hidden="true" />
        </span>
        <h1 className="font-display text-h3 font-bold text-ink">
          {q
            ? `Nothing matches “${q}”${block ? ` in ${block.name}` : ""} in the last 7 days.`
            : block || category
              ? `No ${emptyWhat}${block ? ` in ${block.name}` : ""} in the last 7 days.`
              : "Nothing posted in the last 7 days."}
        </h1>
        {block ? (
          <>
            <p className="text-stone">Lost something here? Try the desk.</p>
            <div className="w-full">
              <BlockDesks block={block} blocks={blocks} desks={desks} />
            </div>
            <TellMeLink blockSlug={block.slug} categorySlug={category?.slug} />
          </>
        ) : (
          <p className="text-stone">Lost something? It may be waiting at a desk.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {!block && (
            <Link href="/desks" className="inline-flex min-h-11 items-center btn-secondary">
              See desks
            </Link>
          )}
          <Link href="/found/new" className="inline-flex min-h-11 items-center gap-2 btn-secondary">
            <Plus className="size-5" strokeWidth={1.75} aria-hidden="true" />
            Post a found item
          </Link>
        </div>
      </div>
      <OlderPosts posts={older} blocks={blockById} categories={categoryById} desks={deskById} now={now} />
    </>
  );
}

/** Baymard: say what the list is showing, how many, and give one tap to clear the filters. */
function FeedSummary({ count, block, category, q }: { count: number; block?: Block; category?: Category; q: string }) {
  const filtered = Boolean(block || category || q);
  return (
    <div className="mt-5 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <p className="text-small text-stone">
        <span className="font-bold text-ink">{count}</span> found in the last 7 days
        {filtered && (
          <>
            {" "}
            · {q ? `“${q}”` : category ? category.name : "everything"}
            {q && category ? ` · ${category.name}` : ""}
            {block ? ` in ${block.name}` : ""}
          </>
        )}
      </p>
      {filtered && (
        <Link
          href="/"
          scroll={false}
          className="inline-flex min-h-11 items-center gap-1 rounded-pill px-2 text-small font-bold text-teal transition-colors hover:bg-teal-soft"
        >
          <X className="size-4" strokeWidth={2} aria-hidden="true" />
          Clear filters
        </Link>
      )}
    </div>
  );
}
