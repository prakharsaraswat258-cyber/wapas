import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense } from "react";
import { BlockDesks } from "@/components/found/BlockDesks";
import { BlockTag } from "@/components/found/BlockTag";
import { FoundCard } from "@/components/found/FoundCard";
import { PostItLink } from "@/components/found/PostItLink";
import { TellMeLink } from "@/components/lost/TellMeLink";
import { getOpenPostsInBlock, getReferenceData } from "@/lib/found/data";
import { olderTag } from "@/lib/lost/present";
import { daysSince, isInRecentFeed } from "@/lib/rules/time";
import BlockSkeleton from "./skeleton";

const loadBlock = cache(async (slug: string) => {
  const ref = await getReferenceData();
  const block = ref.blocks.find((b) => b.slug === slug);
  return block ? { ...ref, block } : null;
});

export async function generateMetadata({ params }: PageProps<"/desks/[blockSlug]">): Promise<Metadata> {
  const { blockSlug } = await params;
  const data = await loadBlock(blockSlug);
  if (!data) return { title: "Not found · Wapas" };
  return {
    title: `${data.block.name} desks and found items · Wapas`,
    description: `Where to hand in found items in ${data.block.name}, and what's been found there.`,
  };
}

// An unknown block is a real 404: decided before anything streams.
export default async function BlockDesksPage(props: PageProps<"/desks/[blockSlug]">) {
  const { blockSlug } = await props.params;
  if (!(await loadBlock(blockSlug))) notFound();
  return (
    <Suspense fallback={<BlockSkeleton />}>
      <BlockBody {...props} />
    </Suspense>
  );
}

async function BlockBody({ params }: PageProps<"/desks/[blockSlug]">) {
  const { blockSlug } = await params;
  const data = await loadBlock(blockSlug);
  if (!data) notFound();

  const { block, blocks, categories, desks } = data;
  const now = new Date();
  const posts = await getOpenPostsInBlock(now, block.id);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const deskById = new Map(desks.map((d) => [d.id, d]));
  // D4: the recent feed's posts first, then older open ones tagged "may have moved".
  const open = posts.filter((p) => categoryById.has(p.category_id));
  const visible = [...open.filter((p) => isInRecentFeed(p, now)), ...open.filter((p) => !isInRecentFeed(p, now))];

  return (
    <section className="px-side pt-6 pb-10">
      <BlockTag name={block.name} size="lg" />
      <h1 className="mt-3 font-display text-h1 font-bold text-ink">Desks in {block.name}</h1>
      <div className="mt-4">
        <BlockDesks block={block} blocks={blocks} desks={desks} />
      </div>

      <h2 className="mt-10 font-display text-h2 font-bold text-ink">Found in {block.name}</h2>
      {visible.length > 0 ? (
        <ul aria-label="Found items" className="mt-4 flex flex-col gap-4">
          {visible.map((post) => (
            <li key={post.short_id}>
              <FoundCard
                post={post}
                block={block}
                category={categoryById.get(post.category_id)!}
                desk={post.desk_id ? (deskById.get(post.desk_id) ?? null) : null}
                now={now}
                olderTag={isInRecentFeed(post, now) ? undefined : olderTag(daysSince(post.created_at, now))}
              />
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-3 flex flex-col gap-4">
          <p className="text-stone">Nothing open here right now. Lost something here?</p>
          <TellMeLink blockSlug={block.slug} />
          <PostItLink />
        </div>
      )}

      <Link href="/desks" className="mt-8 inline-flex min-h-11 items-center text-teal underline underline-offset-4">
        All desks
      </Link>
    </section>
  );
}
