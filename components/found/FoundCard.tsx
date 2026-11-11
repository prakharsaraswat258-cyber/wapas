import Link from "next/link";
import { CircleCheck, Hand, History, MapPin, ShieldCheck } from "lucide-react";
import { dayLabel, shortTimeAgo } from "@/lib/format/time";
import { photoUrl, type Block, type Category, type Desk, type PublicPost } from "@/lib/found/data";
import { ID_CARD_SLUG, statusLine } from "@/lib/found/present";
import { BlockTag } from "./BlockTag";
import { PostPhoto } from "./PostPhoto";

type Props = {
  post: PublicPost;
  block: Block;
  category: Category;
  desk: Desk | null;
  now: Date;
  priority?: boolean;
  /** D4: "Posted 10 days ago, may have moved" on posts that have left the recent feed. */
  olderTag?: string;
};

const statusIcon = {
  at_desk: ShieldCheck,
  left_in_place: MapPin,
  with_finder: Hand,
} as const;

// Direction A (DESIGN.md "Chosen direction"): one big 4:3 photo per card with the
// tilted lime block tag on it.
export function FoundCard({ post, block, category, desk, now, priority, olderTag }: Props) {
  const isIdCard = category.slug === ID_CARD_SLUG;
  const thumb = !isIdCard && post.thumb_path ? photoUrl(post.thumb_path) : null;
  const StatusIcon = statusIcon[post.status as keyof typeof statusIcon] ?? CircleCheck;

  return (
    <Link href={`/item/${post.short_id}`} className="block overflow-hidden rounded-card border border-line bg-white">
      <PostPhoto
        src={thumb}
        alt={`${category.name} found in ${block.name}`}
        icon={category.icon}
        sizes="(max-width: 480px) 100vw, 448px"
        priority={priority}
      >
        <BlockTag name={block.name} className="absolute top-3 left-0 origin-left -rotate-3" />
      </PostPhoto>
      <div className="flex flex-col gap-1 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="font-display text-h2 font-bold text-ink">{isIdCard ? "ID card" : category.name}</h2>
          <span className="shrink-0 text-small text-stone">{shortTimeAgo(post.created_at, now)}</span>
        </div>
        {isIdCard ? (
          <>
            <p className="text-small text-ink">
              {block.name} · {dayLabel(post.found_at, now)} · name starts with {post.id_initial}
            </p>
            <p className="text-small text-stone">Photo hidden to protect the owner</p>
          </>
        ) : (
          <p className="flex items-center gap-1.5 text-small text-teal">
            <StatusIcon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{statusLine(post, block, desk)}</span>
          </p>
        )}
        {olderTag && (
          <p className="flex items-center gap-1.5 text-small text-stone">
            <History className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {olderTag}
          </p>
        )}
      </div>
    </Link>
  );
}
