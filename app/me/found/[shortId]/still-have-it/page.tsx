import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, MapPin } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { StillHaveIt } from "@/components/me/StillHaveIt";
import { markAlertsSeen } from "@/lib/alerts/seen";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { nearestDesk } from "@/lib/desks";
import { formatShortDate, timeAgo } from "@/lib/format/time";
import { getReferenceData } from "@/lib/found/data";
import { getMyPost, myPhotoUrl } from "@/lib/found/mine";
import { ID_CARD_SLUG, myStatusLine } from "@/lib/found/present";
import { canAnswerStillHaveIt, isInRecentFeed } from "@/lib/rules/time";

export const metadata: Metadata = { title: "Still have it? · Wapas", robots: { index: false } };

// E1: the day-7 (and day-30) nudge, and where claims that timed out (C4b) send
// the finder. Keep it up 7 more days, say it's at the desk, or close the post.
export default async function Page({ params }: PageProps<"/me/found/[shortId]/still-have-it">) {
  const { shortId } = await params;
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt title="Still have it?" message="Sign in to answer about your post." reason="to answer" finishing={Boolean(account)} />
    );
  }

  const [mine, { blocks, categories, desks }] = await Promise.all([getMyPost(account.id, shortId), getReferenceData()]);
  if (!mine) notFound();
  const { post } = mine;
  const idCard = categories.find((c) => c.id === post.category_id)?.slug === ID_CARD_SLUG;
  const [thumbUrl] = await Promise.all([
    idCard ? null : myPhotoUrl(post, post.thumb_path),
    markAlertsSeen(account.id, `/me/found/${shortId}/still-have-it`),
  ]);
  const block = blocks.find((b) => b.id === post.block_id) ?? null;
  const category = categories.find((c) => c.id === post.category_id) ?? null;
  const desk = desks.find((d) => d.id === post.desk_id) ?? null;
  const handoverDesk = block ? nearestDesk(block, blocks, desks) : null;
  const now = new Date();
  const isIdCard = category?.slug === ID_CARD_SLUG;
  const name = isIdCard ? "the ID card" : `the ${category?.name.toLowerCase() ?? "item"}`;
  const thumb = thumbUrl;
  const answerable = canAnswerStillHaveIt(post, now);
  const kept = post.feed_until && isInRecentFeed(post, now) && !post.finder_unresponsive;

  return (
    <article className="px-side pt-4 pb-12">
      <Link href={`/me/found/${shortId}`} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 px-2 font-bold text-teal">
        <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
        Your post
      </Link>

      <div className="mt-3 flex items-center gap-3">
        <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-card bg-line text-stone">
          {thumb ? (
            // Our own pre-sized photo (next/image allows public URLs only).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={thumb} alt="" className="size-full object-cover" />
          ) : (
            <CategoryIcon icon={category?.icon ?? "package"} className="size-8" />
          )}
        </div>
        <div className="min-w-0">
          <p className="font-bold text-ink">{isIdCard ? "ID card" : (category?.name ?? "Item")}</p>
          <p className="flex items-center gap-1 text-small text-stone">
            <MapPin className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span className="truncate">
              {block?.name}
              {post.room_spot ? `, ${post.room_spot}` : ""}
            </span>
          </p>
          <p className="text-small text-stone">Posted {timeAgo(post.created_at, now)}</p>
        </div>
      </div>

      {answerable ? (
        <>
          <h1 className="mt-6 font-display text-h1 font-bold text-ink">Still have {name}?</h1>
          {post.finder_unresponsive ? (
            <p className="mt-2 text-ink">
              Claims on it timed out after a week without an answer. Let people know where it is now.
            </p>
          ) : kept ? (
            <p className="mt-2 text-ink">It&apos;s in the feed until {formatShortDate(post.feed_until!)}. Thanks for keeping it safe.</p>
          ) : (
            <p className="mt-2 text-ink">
              It&apos;s left the recent feed, but people searching {block?.name ?? "the block"} can still find it.
            </p>
          )}
          <div className="mt-6">
            <StillHaveIt postId={post.id} deskName={handoverDesk?.name ?? null} />
          </div>
          {handoverDesk && (
            <p className="mt-2 text-small text-stone">
              {handoverDesk.name} is open {handoverDesk.hours}. The desk checks it&apos;s theirs, so you don&apos;t have to.
            </p>
          )}
        </>
      ) : (
        <>
          <h1 className="mt-6 font-display text-h1 font-bold text-ink">
            {post.status === "at_desk"
              ? `Thanks for taking it to ${desk?.name ?? "the desk"}`
              : post.status === "unclaimed_closed"
                ? "Closed. Thanks for letting us know."
                : "Nothing to answer right now"}
          </h1>
          <p className="mt-2 text-ink">
            Your post: <strong className="text-teal">{myStatusLine(post.status, desk?.name ?? null)}</strong>
          </p>
          <Link href={`/me/found/${shortId}`} className="mt-4 inline-flex min-h-11 items-center text-teal underline underline-offset-4">
            See your post
          </Link>
        </>
      )}
    </article>
  );
}
