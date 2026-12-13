import type { Block, Category, Desk, PublicPost } from "@/lib/found/data";
import { olderTag } from "@/lib/lost/present";
import { daysSince } from "@/lib/rules/time";
import { FoundCard } from "./FoundCard";

/**
 * D4: open posts that have left the recent feed, below the recent ones, each
 * tagged "Posted N days ago, may have moved". Nothing when there are none.
 */
export function OlderPosts({
  posts,
  blocks,
  categories,
  desks,
  now,
  title = "Posted earlier",
  note = "Still open, but these may have moved since.",
}: {
  /** Leave empty when the page already says what these are. */
  title?: string;
  note?: string;
  posts: PublicPost[];
  blocks: Map<string, Block>;
  categories: Map<string, Category>;
  desks: Map<string, Desk>;
  now: Date;
}) {
  const visible = posts.filter((p) => blocks.has(p.block_id) && categories.has(p.category_id));
  if (visible.length === 0) return null;
  return (
    <section aria-labelledby={title ? "older-heading" : undefined} className={title ? "mt-8" : "mt-4"}>
      {title && (
        <>
          <h2 id="older-heading" className="font-display text-h3 font-bold text-ink">
            {title}
          </h2>
          <p className="mt-1 text-small text-stone">{note}</p>
        </>
      )}
      <ul aria-label="Posted earlier" className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {visible.map((post) => (
          <li key={post.short_id}>
            <FoundCard
              post={post}
              block={blocks.get(post.block_id)!}
              category={categories.get(post.category_id)!}
              desk={post.desk_id ? (desks.get(post.desk_id) ?? null) : null}
              now={now}
              olderTag={olderTag(daysSince(post.created_at, now))}
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
