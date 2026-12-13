import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeft, CircleCheck, Clock, EyeOff, Hourglass, MapPin } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { ChatLink } from "@/components/chat/ChatLink";
import { ClaimForm } from "@/components/claims/ClaimForm";
import { FollowUpAnswer, WithdrawClaim } from "@/components/claims/MyClaimActions";
import { quietLink } from "@/components/claims/styles";
import { BlockTag } from "@/components/found/BlockTag";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { DeskCard } from "@/components/found/DeskCard";
import { FinderNotResponding } from "@/components/found/FinderNotResponding";
import { ReportButton } from "@/components/safety/ReportButton";
import { markAlertsSeen } from "@/lib/alerts/seen";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { claimPhotoUrl, getClaimQuestion, getMyClaimLimitState, getMyClaims, type MyClaim } from "@/lib/claims/data";
import { claimLimitLine, myClaimLine, sentLine } from "@/lib/claims/present";
import { canAnswerFollowUp, canWithdraw, checkClaimLimits, standingOnItem } from "@/lib/claims/rules";
import { nearestDesk } from "@/lib/desks";
import { formatDate, timeAgo } from "@/lib/format/time";
import { getPost, getReferenceData, isPostHidden, photoUrl, type Desk, type PublicPost } from "@/lib/found/data";
import ClaimSkeleton from "./skeleton";
import { ID_CARD_SLUG, itemTitle, placeName } from "@/lib/found/present";
import { isFinderSlowToReply, isOpen } from "@/lib/rules/time";
import { getReturnForClaim } from "@/lib/returns/data";
import { handoverState, ownerItemNoun } from "@/lib/returns/rules";
import { Handover } from "@/components/returns/Handover";

export const metadata: Metadata = { title: "Is it yours? · Wapas", robots: { index: false } };

// O-2 Claim an item. Signed out: the item and a sign-in button (no wall on
// arrival). Signed in: my claim's status if I have one, else the finder's
// question and the form, or the reason there's no in-app claim (rule C7).
// The post is read before anything streams, so an unknown item is a real 404
// and a hidden one a real redirect (getPost and isPostHidden are cached).
export default async function ClaimPage(props: PageProps<"/item/[shortId]/claim">) {
  const { shortId } = await props.params;
  if (!(await getPost(shortId))) {
    if (await isPostHidden(shortId)) redirect(`/item/${shortId}`);
    notFound();
  }
  return (
    <Suspense fallback={<ClaimSkeleton />}>
      <ClaimBody {...props} />
    </Suspense>
  );
}

async function ClaimBody({ params }: PageProps<"/item/[shortId]/claim">) {
  const { shortId } = await params;
  const [post, { blocks, categories, desks }, account] = await Promise.all([
    getPost(shortId),
    getReferenceData(),
    getAccount(),
  ]);
  if (!post) {
    // A2: the item page says it's being checked.
    if (await isPostHidden(shortId)) redirect(`/item/${shortId}`);
    notFound();
  }
  const block = blocks.find((b) => b.id === post.block_id);
  const category = categories.find((c) => c.id === post.category_id);
  if (!block || !category) notFound();

  const now = new Date();
  const isIdCard = category.slug === ID_CARD_SLUG;
  const title = itemTitle(post, category);
  const desk = post.desk_id ? (desks.find((d) => d.id === post.desk_id) ?? null) : null;
  const handoverDesk = nearestDesk(block, blocks, desks);
  const summary = (
    <ItemSummary post={post} title={title} blockName={placeName(post, block)} icon={category.icon} isIdCard={isIdCard} now={now} />
  );

  if (!account || !isProfileComplete(account.profile)) {
    return (
      <Shell shortId={shortId}>
        {summary}
        <SignInPrompt
          title="Is it yours?"
          message="Answer one question from the finder to show it's yours."
          reason="to claim it"
          action="Claim it"
          inline
          finishing={Boolean(account)}
        />
      </Shell>
    );
  }

  const [question, myClaims] = await Promise.all([
    getClaimQuestion(shortId),
    getMyClaims(shortId),
    markAlertsSeen(account.id, `/item/${shortId}/claim`),
  ]);

  if (question?.is_own) {
    return (
      <Shell shortId={shortId}>
        {summary}
        <Section heading="This is your post">
          <p className="text-ink">People who claim it show up on your post.</p>
          <Link href={`/me/found/${shortId}`} className={quietLink}>
            See claims on your post
          </Link>
        </Section>
      </Shell>
    );
  }

  const standing = standingOnItem(myClaims);

  if (standing.kind === "live") {
    const claim = standing.claim;
    const approved = claim.status === "approved";
    const [photo, handover] = await Promise.all([
      approved && isIdCard ? claimPhotoUrl(claim) : Promise.resolve(null),
      approved ? getReturnForClaim(claim.id) : Promise.resolve(null),
    ]);
    return (
      <Shell shortId={shortId}>
        {summary}
        <MyClaimStatus claim={claim} isIdCard={isIdCard} photo={photo} now={now} />
        {approved && (
          <Handover
            claimId={claim.id}
            role="owner"
            otherName={claim.finder_first_name}
            myName={account.profile!.first_name ?? "you"}
            itemNoun={ownerItemNoun(category.slug)}
            state={handoverState(handover)}
          />
        )}
      </Shell>
    );
  }

  const lastClaim = standing.kind === "tried_twice" ? standing.last : standing.previous;
  const lastNote = lastClaim?.decision_note ? <DecisionNote claim={lastClaim} /> : null;

  // C4b: claims timed out because the finder stopped answering. The block's desks instead.
  if (!question && post.finder_unresponsive && post.status === "with_finder" && isOpen(post, now)) {
    return (
      <Shell shortId={shortId}>
        {summary}
        {lastNote}
        <Section heading="The finder isn't responding">
          <FinderNotResponding block={block} blocks={blocks} desks={desks} />
        </Section>
      </Shell>
    );
  }

  // No in-app claim: the item isn't with the finder (or the post has closed).
  if (!question) {
    return (
      <Shell shortId={shortId}>
        {summary}
        {lastNote}
        <NoClaimHere post={post} blockName={block.name} desk={desk} handoverDesk={handoverDesk} now={now} />
      </Shell>
    );
  }

  const finderName = question.finder_first_name ?? "The finder";

  if (standing.kind === "tried_twice") {
    return (
      <Shell shortId={shortId}>
        {summary}
        {lastNote}
        <Section heading="You've already tried twice for this item">
          <p className="text-ink">If it&apos;s yours, a desk can help.</p>
          {handoverDesk && <DeskCard desk={handoverDesk} />}
        </Section>
      </Shell>
    );
  }

  const limits = checkClaimLimits(await getMyClaimLimitState(account.id), now);
  if (limits.kind === "paused") {
    return (
      <Shell shortId={shortId}>
        {summary}
        <Section heading="Claiming is paused">
          <p className="text-ink">{claimLimitLine(formatDate(limits.until))}</p>
        </Section>
      </Shell>
    );
  }

  return (
    <Shell shortId={shortId}>
      {summary}
      {lastNote}
      <h1 className="mt-6 font-display text-h1 font-bold text-ink">
        {standing.attempt === 2 ? "Try once more" : "Is it yours?"}
      </h1>
      <p className="mt-1 text-stone">
        {isIdCard
          ? `Type the name exactly as it's printed. ${finderName} has the card.`
          : `Answer ${finderName}'s question. Only ${finderName} sees your answer.`}
      </p>
      <ClaimForm
        shortId={shortId}
        isIdCard={question.is_id_card}
        question={question.question}
        finderName={finderName}
        attempt={standing.attempt}
      />
    </Shell>
  );
}

function Shell({ shortId, children }: { shortId: string; children: React.ReactNode }) {
  return (
    <article className="px-side pt-4 pb-12 lg:pt-8">
      <Link href={`/item/${shortId}`} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 px-2 font-bold text-teal">
        <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
        Item
      </Link>
      {children}
      <p className="mt-8 text-small text-stone">
        Wapas is for lost items. If something was stolen, report it to campus security or the police.
      </p>
    </article>
  );
}

function Section({ heading, children }: { heading: string; children: React.ReactNode }) {
  return (
    <section className="mt-6 flex flex-col gap-3">
      <h1 className="font-display text-h2 font-bold text-ink">{heading}</h1>
      {children}
    </section>
  );
}

/** Photo (never for ID cards), block and time, so the owner knows what they're claiming. */
function ItemSummary({
  post,
  title,
  blockName,
  icon,
  isIdCard,
  now,
}: {
  post: PublicPost;
  title: string;
  blockName: string;
  icon: string;
  isIdCard: boolean;
  now: Date;
}) {
  const thumb = !isIdCard && post.thumb_path ? photoUrl(post.thumb_path) : null;
  return (
    <div className="mt-2 flex items-center gap-3 rounded-card border border-line bg-white p-2 pr-3">
      <span className="flex aspect-[4/3] w-28 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-line text-stone">
        {thumb ? (
          // Pre-sized 480 px thumbnail from our own storage.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb} alt={`${title} found in ${blockName}`} className="size-full object-cover" />
        ) : isIdCard ? (
          <EyeOff className="size-7" strokeWidth={1.75} aria-label="Photo hidden to protect the owner" />
        ) : (
          <CategoryIcon icon={icon} className="size-8" />
        )}
      </span>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="font-display text-h3 font-bold text-ink">{title}</p>
        <BlockTag name={blockName} size="sm" className="self-start" />
        <p className="flex items-center gap-1.5 text-small text-stone">
          <Clock className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          Found {timeAgo(post.found_at, now)}
        </p>
        {isIdCard && post.id_initial && <p className="text-small text-stone">Name starts with {post.id_initial}</p>}
      </div>
    </div>
  );
}

/** The note from the last decision on my claim (rejected or declined). */
function DecisionNote({ claim }: { claim: MyClaim }) {
  return (
    <div className="mt-6 rounded-card border border-line bg-white p-4">
      <p className="font-bold text-ink">{myClaimLine(claim, claim.finder_first_name)}</p>
      <p className="mt-1 text-ink">{claim.decision_note}</p>
    </div>
  );
}

function MyClaimStatus({
  claim,
  isIdCard,
  photo,
  now,
}: {
  claim: MyClaim;
  isIdCard: boolean;
  photo: string | null;
  now: Date;
}) {
  const finder = claim.finder_first_name;
  // C4: 72 hours without an answer (a follow-up restarts the clock, so only plain waits).
  const slow = !claim.follow_up_question && isFinderSlowToReply(claim, now);
  const approved = claim.status === "approved";
  const waiting = claim.status === "pending" && !claim.follow_up_question;

  return (
    <section aria-labelledby="claim-status" className="mt-6">
      <h1 id="claim-status" className="flex items-start gap-2 font-display text-h2 font-bold text-ink">
        {approved ? (
          <CircleCheck className="mt-0.5 size-6 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Hourglass className="mt-0.5 size-6 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        )}
        {waiting ? sentLine(finder) : myClaimLine(claim, finder)}
      </h1>
      {slow && (
        <p className="mt-2 text-ink">
          The finder hasn&apos;t replied yet. We&apos;ve reminded {finder}, and claims time out after a week without an answer.
        </p>
      )}

      {approved && (
        <div className="mt-3 flex flex-col gap-3">
          {claim.post_status !== "returned" && <p className="text-ink">Next: agree where and when to meet.</p>}
          <ChatLink claimId={claim.id} name={finder} className="self-start" />
          {isIdCard && (
            <>
              {photo && (
                // A short-lived signed URL: only the finder and the approved claimant can open it (rule PO2).
                // eslint-disable-next-line @next/next/no-img-element
                <img src={photo} alt="The ID card the finder found" className="aspect-[4/3] w-full rounded-card object-cover" />
              )}
              <p className="text-small text-stone">At the handover, {finder} will check your face against the card.</p>
            </>
          )}
        </div>
      )}

      <dl className="mt-4 flex flex-col gap-3 rounded-card border border-line bg-white p-4">
        <div>
          <dt className="text-small text-stone">{isIdCard ? "The name you typed" : "Your answer"}</dt>
          <dd className="text-ink">{claim.answer}</dd>
        </div>
        {claim.note && (
          <div>
            <dt className="text-small text-stone">Your note</dt>
            <dd className="text-ink">{claim.note}</dd>
          </div>
        )}
        {claim.follow_up_question && claim.follow_up_answer && (
          <div>
            <dt className="text-small text-stone">{finder} asked: {claim.follow_up_question}</dt>
            <dd className="text-ink">{claim.follow_up_answer}</dd>
          </div>
        )}
      </dl>

      {canAnswerFollowUp(claim) && claim.follow_up_question && (
        <FollowUpAnswer claimId={claim.id} question={claim.follow_up_question} finderName={finder} />
      )}
      {canWithdraw(claim) && <WithdrawClaim claimId={claim.id} />}
    </section>
  );
}

/** Rule C7 and closed posts: say where the item is instead of offering a claim. */
function NoClaimHere({
  post,
  blockName,
  desk,
  handoverDesk,
  now,
}: {
  post: PublicPost;
  blockName: string;
  desk: Desk | null;
  handoverDesk: Desk | null;
  now: Date;
}) {
  if (post.status === "claimed") {
    return (
      <Section heading="Someone's claim was accepted">
        <p className="text-ink">If you think it&apos;s yours, report it. The founder looks within 24 hours.</p>
        <ReportButton target="post" refId={post.short_id} label="Report it" />
        {handoverDesk ? (
          <>
            <p className="text-ink">You can also check with the desk.</p>
            <DeskCard desk={handoverDesk} />
          </>
        ) : (
          <p className="text-ink">You can also check the desks near {blockName}.</p>
        )}
      </Section>
    );
  }
  if (isOpen(post, now) && post.status === "at_desk") {
    return (
      <Section heading={desk ? `It's at ${desk.name}` : `It's at a desk in ${blockName}`}>
        <p className="text-ink">Bring your ID. The desk checks it&apos;s yours, so there&apos;s nothing to claim here.</p>
        {desk && <DeskCard desk={desk} />}
      </Section>
    );
  }
  if (isOpen(post, now) && post.status === "with_finder") {
    // A founder-seeded post with no finder account: nobody can check a claim in the app.
    return (
      <Section heading="Ask at the desk for this one">
        <p className="text-ink">Claims for this item are checked in person. Bring your ID.</p>
        {handoverDesk && <DeskCard desk={handoverDesk} />}
      </Section>
    );
  }
  if (isOpen(post, now) && post.status === "left_in_place") {
    return (
      <Section heading="It was left where it was found">
        <p className="flex gap-2 text-ink">
          <MapPin className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <span>
            {blockName}
            {post.room_spot ? `, ${post.room_spot}` : ""}. It may have moved.
          </span>
        </p>
      </Section>
    );
  }
  return (
    <Section heading="This post is closed">
      {handoverDesk ? (
        <>
          <p className="text-ink">If it&apos;s yours, check with the desk.</p>
          <DeskCard desk={handoverDesk} />
        </>
      ) : (
        <Link href="/" className={quietLink}>
          See what else has been found
        </Link>
      )}
    </Section>
  );
}
