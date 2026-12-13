import Link from "next/link";
import { ChevronRight, CircleCheck, Hand, MapPin, ShieldCheck } from "lucide-react";
import { PostPhoto } from "@/components/found/PostPhoto";
import { timeAgo } from "@/lib/format/time";
import { photoUrl, type Block, type Category, type Desk, type PublicPost } from "@/lib/found/data";
import { ID_CARD_SLUG, itemTitle, placeName, statusLine } from "@/lib/found/present";
import { daysSince } from "@/lib/rules/time";

const statusIcon = {
  at_desk: ShieldCheck,
  left_in_place: MapPin,
  with_finder: Hand,
} as const;

/** After this many days an item may have moved (rule D4), so the row says so. */
const MAY_HAVE_MOVED_DAYS = 8;

// One compact row per found item: a small photo, what it is, where and when it
// was found, and where it is now. Several fit on one phone screen, so someone
// can rule items in or out at a glance; the whole row opens the item.
export function LostResultRow({
  post,
  block,
  category,
  desk,
  now,
  priority,
}: {
  post: PublicPost;
  block: Block;
  category: Category;
  desk: Desk | null;
  now: Date;
  priority?: boolean;
}) {
  const isIdCard = category.slug === ID_CARD_SLUG;
  const title = itemTitle(post, category);
  const place = placeName(post, block);
  const where = place === block.name && post.room_spot ? `${block.name}, ${post.room_spot}` : place;
  const thumb = !isIdCard && post.thumb_path ? photoUrl(post.thumb_path) : null;
  const StatusIcon = statusIcon[post.status as keyof typeof statusIcon] ?? CircleCheck;
  const old = daysSince(post.created_at, now) >= MAY_HAVE_MOVED_DAYS;

  return (
    <Link
      href={`/item/${post.short_id}`}
      className="card-link group flex items-stretch gap-3 overflow-hidden rounded-card border border-line bg-white p-2 pr-3"
    >
      <PostPhoto
        src={thumb}
        alt={`${title} found in ${place}`}
        icon={category.icon}
        sizes="88px"
        priority={priority}
        iconClassName="size-8"
        className="w-22 shrink-0 self-start rounded-[10px]"
      />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-1 py-0.5">
        <h3 className="truncate font-display text-h3 font-bold text-ink">{title}</h3>
        <p className="line-clamp-2 text-small text-ink">{where}</p>
        <p className="text-small text-stone">
          Found {timeAgo(post.found_at, now)}
          {isIdCard && post.id_initial ? ` · name starts with ${post.id_initial}` : ""}
          {old ? " · may have moved" : ""}
        </p>
        <p className="flex min-w-0 items-start gap-1 text-small font-bold text-teal">
          <StatusIcon className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span>{statusLine(post, block, desk)}</span>
        </p>
      </div>
      <ChevronRight
        className="size-5 shrink-0 self-center text-stone transition-transform group-hover:translate-x-0.5"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </Link>
  );
}
