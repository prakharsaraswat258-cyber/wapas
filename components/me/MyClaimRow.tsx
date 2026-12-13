import Link from "next/link";
import { ChevronRight, EyeOff } from "lucide-react";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import type { MyClaim } from "@/lib/claims/data";
import { myClaimLine } from "@/lib/claims/present";
import { isLiveClaim } from "@/lib/claims/rules";
import { timeAgo } from "@/lib/format/time";
import { photoUrl, type Block, type Category } from "@/lib/found/data";
import { ID_CARD_SLUG } from "@/lib/found/present";

// One of my claims in Me → My claims. Opens the claim page (O-2).
export function MyClaimRow({
  claim,
  block,
  category,
  now,
}: {
  claim: MyClaim;
  block: Block | null;
  category: Category | null;
  now: Date;
}) {
  const isIdCard = category?.slug === ID_CARD_SLUG;
  const thumb = !claim.photo_is_private && claim.thumb_path ? photoUrl(claim.thumb_path) : null;
  const live = isLiveClaim(claim.status);

  return (
    <Link
      href={`/item/${claim.short_id}/claim`}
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
          {isIdCard ? "ID card" : (category?.name ?? "Item")}
          {block ? ` in ${block.name}` : ""}
        </span>
        <span className={`text-small ${live ? "text-teal" : "text-stone"}`}>
          {myClaimLine(claim, claim.finder_first_name)}
        </span>
        <span className="text-small text-stone">Claimed {timeAgo(claim.created_at, now)}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-stone" strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}
