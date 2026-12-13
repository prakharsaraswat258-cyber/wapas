import Link from "next/link";
import { CircleCheck, Hand, History, MapPin, ShieldCheck } from "lucide-react";
import { dayLabel, shortTimeAgo } from "@/lib/format/time";
import { photoUrl, type Block, type Category, type Desk, type PublicPost } from "@/lib/found/data";
import { ID_CARD_SLUG, itemTitle, placeName, statusLine } from "@/lib/found/present";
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
// tilted lime block tag on it. The redesign keeps the tag as the one bold element,
// moves "2 h ago" onto the photo and puts the status in a soft teal pill, so the
// card reads in one glance: what, where, where it is now.
export function FoundCard({ post, block, category, desk, now, priority, olderTag }: Props) {
  const isIdCard = category.slug === ID_CARD_SLUG;
  const thumb = !isIdCard && post.thumb_path ? photoUrl(post.thumb_path) : null;
  const title = itemTitle(post, category);
  const place = placeName(post, block);
  const StatusIcon = statusIcon[post.status as keyof typeof statusIcon] ?? CircleCheck;

  return (
    <Link
      href={`/item/${post.short_id}`}
      className="card-link group flex h-full flex-col overflow-hidden rounded-card border border-line bg-white"
    >
      <PostPhoto
        src={thumb}
        alt={`${title} found in ${place}`}
        icon={category.icon}
        sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 400px"
        priority={priority}
        imageClassName="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
      >
        <BlockTag name={place} className="absolute top-3 left-0 max-w-[75%] origin-left -rotate-3" />
        <span className="absolute top-3 right-3 rounded-pill bg-white/90 px-2.5 py-0.5 text-xsmall font-bold text-ink backdrop-blur-sm">
          {shortTimeAgo(post.created_at, now)}
        </span>
      </PostPhoto>
      <div className="flex flex-1 flex-col gap-2 p-4">
        <h2 className="font-display text-h2 font-bold text-ink">{title}</h2>
        {isIdCard ? (
          <>
            <p className="text-small text-ink">
              {place} · {dayLabel(post.found_at, now)} · name starts with {post.id_initial}
            </p>
            <p className="text-small text-stone">Photo hidden to protect the owner</p>
          </>
        ) : (
          <p className="flex min-w-0 items-center gap-1.5 max-w-full self-start rounded-pill bg-teal-soft py-1 pr-3 pl-2 text-small text-teal">
            <StatusIcon className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">{statusLine(post, block, desk)}</span>
          </p>
        )}
        {olderTag && (
          <p className="mt-auto flex items-center gap-1.5 text-small text-stone">
            <History className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {olderTag}
          </p>
        )}
      </div>
    </Link>
  );
}
