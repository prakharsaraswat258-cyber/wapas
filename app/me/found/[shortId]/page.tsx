import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, ChevronRight, EyeOff, KeyRound, MapPin } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { BlockTag } from "@/components/found/BlockTag";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { ReviewClaims } from "@/components/claims/ReviewClaims";
import { DeletePost, MyPostEditor } from "@/components/me/MyPostEditor";
import { markAlertsSeen } from "@/lib/alerts/seen";
import { getAccount } from "@/lib/auth/account";
import { getClaimsOnMyPost } from "@/lib/claims/data";
import { isProfileComplete } from "@/lib/auth/profile";
import { nearestDesk } from "@/lib/desks";
import { formatDate, timeAgo } from "@/lib/format/time";
import { getReferenceData } from "@/lib/found/data";
import { getMyPost, myPhotoUrl } from "@/lib/found/mine";
import MyPostSkeleton from "./skeleton";
import { isHandover } from "@/lib/found/post-rules";
import { ID_CARD_SLUG, itemTitle, myStatusLine } from "@/lib/found/present";
import { canAnswerStillHaveIt, isOpen, isOpenStatus } from "@/lib/rules/time";
import { getReturnForClaim } from "@/lib/returns/data";
import { handoverState, ownerItemNoun } from "@/lib/returns/rules";
import { Handover } from "@/components/returns/Handover";

export const metadata: Metadata = { title: "Your found item · Wapas", robots: { index: false } };

// The finder's own post: photo (ID cards through a short-lived signed URL),
// hidden question and answer (visible to the finder only), edit, close, delete.
// F-3: claims to review while the finder has it (none at a desk or left where
// found: the desk or the spot does the check).
// "Is this my post?" is decided before anything streams, so it's a real 404
// otherwise (getAccount and getMyPost are cached; PostBody reuses them).
export default async function Page(props: PageProps<"/me/found/[shortId]">) {
  const { shortId } = await props.params;
  const account = await getAccount();
  if (account && isProfileComplete(account.profile) && !(await getMyPost(account.id, shortId))) notFound();
  return (
    <Suspense fallback={<MyPostSkeleton />}>
      <PostBody {...props} />
    </Suspense>
  );
}

async function PostBody({ params }: PageProps<"/me/found/[shortId]">) {
  const { shortId } = await params;
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt
        title="Your found item"
        message="Sign in to see your post."
        reason="to see your post"
        finishing={Boolean(account)}
      />
    );
  }

  const [mine, { blocks, categories, desks }] = await Promise.all([getMyPost(account.id, shortId), getReferenceData()]);
  if (!mine) notFound();
  const { post, answer } = mine;
  const reviewing = post.status === "with_finder" || post.status === "claimed";
  // Claimed or returned: the approved claim's handover (Mark returned, B-2).
  const handingOver = post.status === "claimed" || post.status === "returned";
  const [claims] = await Promise.all([
    reviewing || handingOver ? getClaimsOnMyPost(post.id) : Promise.resolve([]),
    markAlertsSeen(account.id, `/me/found/${shortId}`),
  ]);
  const approved = handingOver ? (claims.find((c) => c.status === "approved") ?? null) : null;
  const handover = approved ? await getReturnForClaim(approved.id) : null;
  const block = blocks.find((b) => b.id === post.block_id) ?? null;
  const category = categories.find((c) => c.id === post.category_id) ?? null;
  const desk = desks.find((d) => d.id === post.desk_id) ?? null;
  const isIdCard = category?.slug === ID_CARD_SLUG;
  const now = new Date();
  const open = isOpen(post, now);
  const photo = await myPhotoUrl(post, post.photo_path);
  const handoverDesk = block ? nearestDesk(block, blocks, desks) : null;
  // An open status past its closing date reads as closed until the tick closes it (phase 10).
  const statusText = isOpenStatus(post.status) && !open ? "Closed" : myStatusLine(post.status, desk?.name ?? null);

  return (
    <article className="px-side pt-4 pb-12">
      <Link href="/me" className="-ml-2 inline-flex min-h-11 items-center gap-1.5 px-2 font-bold text-teal">
        <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
        Me
      </Link>

      <div className="relative mt-2 aspect-[4/3] overflow-hidden rounded-card bg-line">
        {photo ? (
          // A signed URL (ID cards) or our own pre-sized photo; next/image allows public URLs only.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt={`Your photo of the ${category?.name.toLowerCase() ?? "item"}`} className="size-full object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-stone">
            <CategoryIcon icon={category?.icon ?? "package"} className="size-14" />
          </div>
        )}
        {block && <BlockTag name={block.name} className="absolute bottom-3 left-0" />}
      </div>
      {isIdCard && (
        <p className="mt-2 flex items-center gap-1.5 text-small text-stone">
          <EyeOff className="size-4" strokeWidth={1.75} aria-hidden="true" />
          Only you can see this photo. Everyone else sees &ldquo;Photo hidden to protect the owner&rdquo;.
        </p>
      )}

      <h1 className="mt-4 font-display text-h1 font-bold text-ink">{category ? itemTitle(post, category) : "Item"}</h1>
      <ul className="mt-2 flex flex-col gap-1 text-ink">
        <li className="flex gap-2">
          <MapPin className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <span>
            {block?.name}
            {post.room_spot ? `, ${post.room_spot}` : ""}
          </span>
        </li>
        <li className="pl-7 text-stone">
          Posted {timeAgo(post.created_at, now)}
          {post.seconds_to_post !== null ? `, in ${post.seconds_to_post} seconds` : ""}
        </li>
        <li className="pl-7 font-bold text-teal">{statusText}</li>
      </ul>

      {canAnswerStillHaveIt(post, now) && (
        // E1 day 7 / C4b: the post has left the feed, or its claims timed out.
        <Link
          href={`/me/found/${post.short_id}/still-have-it`}
          className="mt-4 flex items-center justify-between gap-3 rounded-card border-[1.5px] border-teal bg-white p-4"
        >
          <span>
            <span className="block font-bold text-ink">
              {post.finder_unresponsive ? "Claims on it timed out" : "Still have it?"}
            </span>
            <span className="block text-small text-stone">Keep it up 7 more days, drop it at a desk, or close it.</span>
          </span>
          <ChevronRight className="size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      )}

      <section aria-labelledby="check-heading" className="mt-6 rounded-card border border-line bg-white p-4">
        <h2 id="check-heading" className="flex items-center gap-2 font-display text-h3 font-bold text-ink">
          <KeyRound className="size-5 text-teal" strokeWidth={1.75} aria-hidden="true" />
          Your check
        </h2>
        {isIdCard ? (
          <p className="mt-2 text-ink">
            Name starts with <strong>{post.id_initial}</strong>. Whoever claims it types the full name on the card.
          </p>
        ) : post.hidden_question ? (
          <dl className="mt-2 flex flex-col gap-2">
            <div>
              <dt className="text-small text-stone">Question</dt>
              <dd className="text-ink">{post.hidden_question}</dd>
            </div>
            <div>
              <dt className="text-small text-stone">Answer</dt>
              <dd className="font-bold text-ink">{answer}</dd>
            </div>
          </dl>
        ) : (
          <p className="mt-2 text-ink">No question: the desk or the spot does the check.</p>
        )}
        <p className="mt-3 text-small text-stone">Only you can see the answer. People claiming it never do.</p>
      </section>

      {approved && post.status === "returned" && (
        <section aria-label="Returned" className="mt-6">
          <Handover
            claimId={approved.id}
            role="finder"
            otherName={approved.claimant_first_name}
            myName={account.profile!.first_name ?? "you"}
            itemNoun={ownerItemNoun(category?.slug)}
            state={handoverState(handover)}
            chatHref={`/chat/${approved.id}`}
          />
        </section>
      )}

      {reviewing && (
        <ReviewClaims
          postId={post.id}
          postStatus={post.status}
          claims={claims}
          isIdCard={isIdCard}
          idInitial={post.id_initial}
          myAnswer={answer}
          deskName={open ? (handoverDesk?.name ?? null) : null}
          closesOn={formatDate(post.closes_at)}
          timeAgoById={Object.fromEntries(claims.map((c) => [c.id, timeAgo(c.created_at, now)]))}
        />
      )}

      {approved && post.status === "claimed" && (
        <Handover
          claimId={approved.id}
          role="finder"
          otherName={approved.claimant_first_name}
          myName={account.profile!.first_name ?? "you"}
          itemNoun={ownerItemNoun(category?.slug)}
          state={handoverState(handover)}
        />
      )}

      <div className="mt-8">
        {open && isHandover(post.status) ? (
          <MyPostEditor
            postId={post.id}
            status={post.status}
            roomSpot={post.room_spot ?? ""}
            deskName={handoverDesk?.name ?? null}
            needsQuestionToKeep={!isIdCard && !post.hidden_question}
          />
        ) : (
          // A closed post can only be deleted.
          <DeletePost postId={post.id} />
        )}
      </div>
    </article>
  );
}
