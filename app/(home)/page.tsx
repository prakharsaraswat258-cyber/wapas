import Link from "next/link";
import { Suspense } from "react";
import { BlockDesks } from "@/components/found/BlockDesks";
import { BlockTag } from "@/components/found/BlockTag";
import { ChipRow } from "@/components/found/ChipRow";
import { DeskCard } from "@/components/found/DeskCard";
import { FoundCard } from "@/components/found/FoundCard";
import { OlderPosts } from "@/components/found/OlderPosts";
import { PostItLink } from "@/components/found/PostItLink";
import { LookingForStrip } from "@/components/lost/LookingForStrip";
import { TellMeLink } from "@/components/lost/TellMeLink";
import { HandInCard, HowItWorksCard } from "@/components/home/HomeAside";
import { HomeHero } from "@/components/home/HomeHero";
import { CardGridSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";
import { getOlderPosts, getRecentFeed, getReferenceData, type Block, type Category, type Desk } from "@/lib/found/data";
import { getLookingFor } from "@/lib/lost/data";
import { getReturnCount } from "@/lib/returns/data";
import { returnCountLine } from "@/lib/returns/rules";
import { SearchX, X } from "lucide-react";
import { ViewTransition } from "react";

function param(value: string | string[] | undefined) {
  return typeof value === "string" ? value : undefined;
}

function feedHref(filters: { block?: string; category?: string }) {
  const params = new URLSearchParams();
  if (filters.block) params.set("block", filters.block);
  if (filters.category) params.set("category", filters.category);
  const query = params.toString();
  return query ? `/?${query}` : "/";
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const params = await searchParams;
  const now = new Date();

  // One stage for everything the top of the page needs; the feed streams in below.
  const [{ blocks, categories, desks }, returnCount, lookingFor] = await Promise.all([
    getReferenceData(),
    getReturnCount(),
    getLookingFor(),
  ]);
  const block = blocks.find((b) => b.slug === param(params.block));
  const category = categories.find((c) => c.slug === param(params.category));
  const countLine = returnCountLine(returnCount ?? 0);

  const blockChips = [
    {
      label: "All blocks",
      href: feedHref({ category: category?.slug }),
      selected: !block,
    },
    ...blocks.map((b) => ({
      label: b.name,
      href: feedHref({ block: b.slug, category: category?.slug }),
      selected: b.id === block?.id,
    })),
  ];
  const categoryChips = [
    {
      label: "Everything",
      href: feedHref({ block: block?.slug }),
      selected: !category,
    },
    ...categories.map((c) => ({
      label: c.name,
      icon: c.icon,
      href: feedHref({ block: block?.slug, category: c.slug }),
      selected: c.id === category?.id,
    })),
  ];

  return (
    <div data-wide className="px-side pt-5 pb-10 lg:px-8 lg:pt-12">
      <HomeHero countLine={countLine} />

      <div className="mt-6 lg:mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <section aria-label="Found on campus" className="min-w-0">
          {/* Phones: who's looking for what, before the feed. Desktop: in the side column. */}
          <div className="lg:hidden">
            <LookingForStrip rows={lookingFor} blocks={blocks} categories={categories} now={now} />
          </div>

          <div className="mt-4 flex flex-col gap-2 lg:mt-0 lg:gap-3">
            <ChipRow label="Filter by block" chips={blockChips} />
            <ChipRow label="Filter by category" chips={categoryChips} />
          </div>

          <Suspense
            key={`${block?.id ?? ""}|${category?.id ?? ""}`}
            fallback={
              <ViewTransition exit="slide-down" default="none">
                <FeedSkeleton />
              </ViewTransition>
            }
          >
            <ViewTransition enter="slide-up" default="none">
              <Feed block={block} category={category} blocks={blocks} categories={categories} desks={desks} now={now} />
            </ViewTransition>
          </Suspense>
        </section>

        <aside aria-label="More" className="mt-10 flex flex-col gap-4 lg:sticky lg:top-24 lg:mt-0 lg:self-start">
          <div className="hidden lg:block">
            <LookingForStrip rows={lookingFor} blocks={blocks} categories={categories} now={now} />
          </div>
          <HandInCard />
          <HowItWorksCard />
        </aside>
      </div>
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
  blocks,
  categories,
  desks,
  now,
}: {
  block: Block | undefined;
  category: Category | undefined;
  blocks: Block[];
  categories: Category[];
  desks: Desk[];
  now: Date;
}) {
  const filters = { blockId: block?.id, categoryId: category?.id };
  const [posts, older] = await Promise.all([
    getRecentFeed(now, filters),
    // D4: a block or category search also shows open posts that left the 7-day feed.
    getOlderPosts(now, filters),
  ]);

  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const deskById = new Map(desks.map((d) => [d.id, d]));

  // "Something else" reads badly as "No something else", so it gets its own words.
  const emptyWhat = !category ? "found items" : category.slug === "other" ? "other items" : category.name.toLowerCase();

  const visible = posts.filter((p) => blockById.has(p.block_id) && categoryById.has(p.category_id));

  return visible.length > 0 ? (
    <>
      <h1 className="sr-only">
        {category ? category.name : "Found items"}
        {block ? ` in ${block.name}` : ""}, last 7 days
      </h1>
      <FeedSummary count={visible.length} block={block} category={category} />
      <ul aria-label="Found items" className="mt-3 grid gap-4 sm:grid-cols-2">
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
      {block && (
        <p className="mt-6 text-small text-stone">
          Desks for {block.name} are on{" "}
          <Link href={`/desks/${block.slug}`} className="link">
            its desk page
          </Link>
          .
        </p>
      )}
    </>
  ) : (
    <div className="mt-6 flex flex-col gap-4">
      <span className="flex size-12 items-center justify-center rounded-pill bg-paper-deep text-stone">
        <SearchX className="size-6" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h1 className="font-display text-h2 font-bold text-ink">
        {block || category
          ? `No ${emptyWhat}${block ? ` in ${block.name}` : ""} in the last 7 days.`
          : "Nothing posted in the last 7 days."}
      </h1>
      <OlderPosts posts={older} blocks={blockById} categories={categoryById} desks={deskById} now={now} />
      {block ? (
        <>
          <p className="text-stone">Lost something here? Lost items often end up at a desk.</p>
          <BlockDesks block={block} blocks={blocks} desks={desks} />
          <TellMeLink blockSlug={block.slug} categorySlug={category?.slug} />
        </>
      ) : (
        <>
          <p className="text-stone">Lost something? Lost items often end up at a desk:</p>
          {/* Grouped by active block, so each desk says where it is. */}
          {blocks.map((b) => {
            const blockDesks = desks.filter((d) => d.block_id === b.id);
            if (blockDesks.length === 0) return null;
            return (
              <div key={b.id} className="flex flex-col gap-3">
                <h2>
                  <BlockTag name={b.name} />
                </h2>
                {blockDesks.map((desk) => (
                  <DeskCard key={desk.id} desk={desk} />
                ))}
              </div>
            );
          })}
          {!desks.some((d) => blockById.has(d.block_id)) && <p className="text-stone">No listed desks yet.</p>}
        </>
      )}
      <PostItLink />
    </div>
  );
}

/** Baymard: say what the list is showing, how many, and give one tap to clear the filters. */
function FeedSummary({ count, block, category }: { count: number; block?: Block; category?: Category }) {
  const filtered = Boolean(block || category);
  return (
    <div className="mt-5 flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <p className="text-small text-stone">
        <span className="font-bold text-ink">{count}</span> found in the last 7 days
        {filtered && (
          <>
            {" "}
            · {category ? category.name : "everything"}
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
