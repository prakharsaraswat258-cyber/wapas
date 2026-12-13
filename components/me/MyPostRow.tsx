import Link from "next/link";
import { ChevronRight, EyeOff } from "lucide-react";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { timeAgo } from "@/lib/format/time";
import { photoUrl, type Block, type Category, type Desk } from "@/lib/found/data";
import type { MyPost } from "@/lib/found/mine";
import { ID_CARD_SLUG, itemTitle, myStatusLine, placeName } from "@/lib/found/present";
import { isOpen, isOpenStatus } from "@/lib/rules/time";

// One of the finder's own posts in Me → Found by me. Opens the edit page.
export function MyPostRow({
  post,
  block,
  category,
  desk,
  now,
}: {
  post: MyPost;
  block: Block | null;
  category: Category | null;
  desk: Desk | null;
  now: Date;
}) {
  const isIdCard = category?.slug === ID_CARD_SLUG;
  const thumb = !post.photo_is_private && post.thumb_path ? photoUrl(post.thumb_path) : null;
  const open = isOpen(post, now);
  // An open status past its closing date reads as closed until the tick closes it (phase 10).
  const line = isOpenStatus(post.status) && !open ? "Closed" : myStatusLine(post.status, desk?.name ?? null);

  return (
    <Link
      href={`/me/found/${post.short_id}`}
      className="card-link flex items-center gap-3 rounded-card border border-line bg-white p-2 pr-3"
    >
      <span className="relative flex aspect-[4/3] w-20 shrink-0 items-center justify-center overflow-hidden rounded-inner bg-paper-deep text-stone">
        {thumb ? (
          // Pre-sized 480 px thumbnail from our own storage.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt="" className="size-full object-cover" />
        ) : isIdCard ? (
          <EyeOff className="size-6" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <CategoryIcon icon={category?.icon ?? "package"} className="size-7" />
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-bold text-ink">
          {category ? itemTitle(post, category) : "Item"}
          {block ? ` · ${placeName(post, block)}` : ""}
        </span>
        <span className={`truncate text-small ${open ? "text-teal" : "text-stone"}`}>
          {line}
        </span>
        <span className="text-small text-stone">Posted {timeAgo(post.created_at, now)}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-stone" strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}
