import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache, Suspense, ViewTransition } from "react";
import { ArrowLeft, Clock, EyeOff, MapPin, Navigation, SearchCheck, Share2, ShieldAlert } from "lucide-react";
import { BlockTag } from "@/components/found/BlockTag";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { DeskCard } from "@/components/found/DeskCard";
import { FinderNotResponding } from "@/components/found/FinderNotResponding";
import { PostPhoto } from "@/components/found/PostPhoto";
import { ClaimStartButton } from "@/components/claims/ClaimStartButton";
import { ReportButton } from "@/components/safety/ReportButton";
import { markAlertsSeen } from "@/lib/alerts/seen";
import { getAccount } from "@/lib/auth/account";
import { getClaimQuestion, getMyClaims } from "@/lib/claims/data";
import { isLiveClaim } from "@/lib/claims/rules";
import { timeAgo } from "@/lib/format/time";
import { getPost, getReferenceData, isPostHidden, photoUrl } from "@/lib/found/data";
import {
  ID_CARD_SLUG,
  itemTitle,
  pageState,
  placeName,
  shareDescription,
  shareTitle,
  whatsappShareUrl,
} from "@/lib/found/present";
import { siteUrl } from "@/lib/site";
import ItemSkeleton from "./skeleton";

// One fetch per request, shared by generateMetadata and the page.
const loadItem = cache(async (shortId: string) => {
  const [post, { blocks, categories, desks }] = await Promise.all([getPost(shortId), getReferenceData()]);
  if (!post) return null;
  const block = blocks.find((b) => b.id === post.block_id);
  const category = categories.find((c) => c.id === post.category_id);
  if (!block || !category) return null;
  // Null when the desk is inactive or lacks permission (RLS hides it).
  const desk = post.desk_id ? (desks.find((d) => d.id === post.desk_id) ?? null) : null;
  return { post, block, category, desk, blocks, desks };
});

/** Signed in: is it my own post, and do I already have a claim on it? */
async function viewerOf(shortId: string, account: Awaited<ReturnType<typeof getAccount>>) {
  if (!account) return { isOwn: false, liveClaim: false };
  const [question, claims] = await Promise.all([getClaimQuestion(shortId), getMyClaims(shortId)]);
  return { isOwn: Boolean(question?.is_own), liveClaim: claims.some((c) => isLiveClaim(c.status)) };
}

const closedText = {
  claimed: "Someone has claimed this. If it's yours, check your inbox.",
  returned: "Returned to its owner.",
  closed: "This post is closed.",
} as const;

export async function generateMetadata({ params }: PageProps<"/item/[shortId]">): Promise<Metadata> {
  const { shortId } = await params;
  const item = await loadItem(shortId);
  if (!item) return { title: "Wapas", robots: { index: false } };

  const { post, block, category } = item;
  const now = new Date();
  const state = pageState(post, now);
  const title = shareTitle(itemTitle(post, category), { name: placeName(post, block) });
  const description = state === "open" ? shareDescription(post, category.slug, now) : closedText[state];
  const url = `${await siteUrl()}/item/${post.short_id}`;
  // ID cards never get a preview image (rule PO2); closed posts show no photo either.
  const image = state === "open" && category.slug !== ID_CARD_SLUG && post.thumb_path ? photoUrl(post.thumb_path) : null;

  return {
    title: `${title} · Wapas`,
    description,
    openGraph: {
      type: "website",
      siteName: "Wapas",
      title,
      description,
      url,
      ...(image ? { images: [{ url: image, width: 480, height: 360, alt: title }] } : {}),
    },
    twitter: { card: image ? "summary_large_image" : "summary", title, description },
  };
}

// A real 404 needs the answer before anything streams (Next docs, streaming.md
// "The HTTP contract"), so the post is read first; everything else streams in
// under the skeleton. loadItem is cached, so ItemBody doesn't read it again.
export default async function ItemPage(props: PageProps<"/item/[shortId]">) {
  const { shortId } = await props.params;
  const item = await loadItem(shortId);
  if (!item) {
    if (await isPostHidden(shortId)) return <BeingChecked />;
    notFound();
  }
  return (
    <Suspense
      fallback={
        <ViewTransition exit="slide-down" default="none">
          <ItemSkeleton />
        </ViewTransition>
      }
    >
      <ViewTransition enter="slide-up" default="none">
        <ItemBody {...props} />
      </ViewTransition>
    </Suspense>
  );
}

async function ItemBody({ params }: PageProps<"/item/[shortId]">) {
  const { shortId } = await params;
  const [item, account] = await Promise.all([loadItem(shortId), getAccount()]);
  if (!item) {
    if (await isPostHidden(shortId)) return <BeingChecked />;
    notFound();
  }

  // A match alert (rule L4) links here: opening the item counts as seeing it.
  // The write runs alongside the reads, not before them.
  const [viewer] = await Promise.all([
    viewerOf(shortId, account),
    account ? markAlertsSeen(account.id, `/item/${shortId}`) : null,
  ]);
  // Rule A1: anyone may report a post, except its finder.
  const report = viewer.isOwn ? null : <ReportButton target="post" refId={shortId} label="Report this post" />;

  const { post, block, category, desk, blocks, desks } = item;
  const now = new Date();
  const state = pageState(post, now);
  const isIdCard = category.slug === ID_CARD_SLUG;
  const title = itemTitle(post, category);
  const place = placeName(post, block);
  const whereFound = place === block.name && post.room_spot ? `${block.name}, ${post.room_spot}` : place;
  const deskPage = `/desks/${block.slug}`;

  if (state !== "open") {
    return (
      <section className="px-side pt-8 pb-10">
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-card bg-white text-stone">
            <CategoryIcon icon={category.icon} className="size-7" />
          </span>
          <div>
            <h1 className="font-display text-h2 font-bold text-ink">{title}</h1>
            <BlockTag name={place} size="sm" />
          </div>
        </div>
        <p className="mt-6 text-h3 text-ink">{closedText[state]}</p>
        <div className="mt-6 flex flex-col gap-3">
          {state === "claimed" && (
            <Link href={`/item/${post.short_id}/claim`} className="link">
              Claimed it? See your claim
            </Link>
          )}
          {state === "closed" && (
            <Link href={deskPage} className="link">
              Desks in {block.name}
            </Link>
          )}
          <Link href="/" className="link">
            See what else has been found
          </Link>
          {report}
        </div>
      </section>
    );
  }

  const shareUrl = whatsappShareUrl(shareTitle(title, { name: place }), `${await siteUrl()}/item/${post.short_id}`);
  const photo = !isIdCard && post.photo_path ? photoUrl(post.photo_path) : null;
  const alt = `${title} found in ${place}`;

  return (
    <article data-wide className="pb-10 lg:px-8 lg:pt-6">
      <div className="mx-auto w-full max-w-[1040px]">
        <Link
          href="/"
          className="mb-4 hidden min-h-11 items-center gap-1.5 rounded-pill pr-3 text-small font-bold text-stone transition-colors hover:text-teal lg:inline-flex"
        >
          <ArrowLeft className="size-4" strokeWidth={2} aria-hidden="true" />
          All found items
        </Link>
        <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
          <div className="lg:sticky lg:top-24 lg:overflow-hidden lg:rounded-card lg:border lg:border-line">
            {isIdCard ? (
              <div className="flex aspect-[4/3] flex-col items-center justify-center gap-2 bg-paper-deep text-stone">
                <EyeOff className="size-10" strokeWidth={1.75} aria-hidden="true" />
                <p className="text-small">Photo hidden to protect the owner</p>
              </div>
            ) : (
              <PostPhoto
                src={photo}
                alt={alt}
                icon={category.icon}
                sizes="(max-width: 1024px) 100vw, 560px"
                priority
              >
                <BlockTag name={place} size="lg" className="absolute bottom-4 left-0 max-w-[85%]" />
              </PostPhoto>
            )}
          </div>

          <div className="px-side pt-5 lg:px-0 lg:pt-0">
            {isIdCard && <BlockTag name={place} className="mb-3 max-w-full" />}
            <h1 className="font-display text-h1 font-bold text-ink lg:text-[40px] lg:leading-[44px]">{title}</h1>
            <ul className="mt-3 flex flex-wrap gap-2 text-small text-ink">
              <li className="inline-flex min-h-8 items-center gap-1.5 rounded-pill border border-line bg-white px-3">
                <MapPin className="size-4 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
                <span>{whereFound}</span>
              </li>
              <li className="inline-flex min-h-8 items-center gap-1.5 rounded-pill border border-line bg-white px-3">
                <Clock className="size-4 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
                <span>Found {timeAgo(post.found_at, now)}</span>
              </li>
              {isIdCard && post.id_initial && (
                <li className="inline-flex min-h-8 items-center rounded-pill border border-line bg-white px-3">
                  Name starts with {post.id_initial}
                </li>
              )}
            </ul>

            <section aria-labelledby="where-now" className="mt-6 rounded-card border border-line bg-white p-4 lg:p-5">
              <h2 id="where-now" className="flex items-center gap-2 font-display text-h3 font-bold text-ink">
                <span className="flex size-8 items-center justify-center rounded-pill bg-teal-soft text-teal">
                  <Navigation className="size-4" strokeWidth={1.75} aria-hidden="true" />
                </span>
                Where it is now
              </h2>
              {post.status === "at_desk" && desk && (
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-ink">At {desk.name}. Bring your ID.</p>
                  <DeskCard desk={desk} />
                  <Link href={deskPage} className="link">
                    All desks in {block.name}
                  </Link>
                </div>
              )}
              {post.status === "at_desk" && !desk && (
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-ink">At a desk in {block.name}.</p>
                  <Link href={deskPage} className="link">
                    See the desks in {block.name}
                  </Link>
                </div>
              )}
              {post.status === "left_in_place" && (
                <p className="mt-3 text-ink">
                  Left where found: {whereFound}. It may have moved.
                </p>
              )}
              {post.status === "with_finder" && (
                <div className="mt-3 flex flex-col gap-3">
                  <p className="text-ink">With the finder.</p>
                  {viewer.isOwn ? (
                    <Link href={`/me/found/${post.short_id}`} className="link">
                      This is your post. See its claims
                    </Link>
                  ) : viewer.liveClaim ? (
                    <Link href={`/item/${post.short_id}/claim`} className="link">
                      You&apos;ve claimed this. See your claim
                    </Link>
                  ) : post.finder_unresponsive ? (
                    // C4b: claims timed out; point to the desks instead of a claim that would go unanswered.
                    <FinderNotResponding block={block} blocks={blocks} desks={desks} />
                  ) : (
                    <ClaimStartButton shortId={post.short_id} />
                  )}
                </div>
              )}
            </section>

            <a
              href={shareUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 flex min-h-11 w-full items-center justify-center gap-2 btn-secondary"
            >
              <Share2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
              Share on WhatsApp
            </a>

            <p className="mt-6 flex gap-2 text-small text-stone">
              <ShieldAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>Wapas is for lost items. If something was stolen, report it to campus security or the police.</span>
            </p>
            {report && <div className="mt-4 border-t border-line pt-2">{report}</div>}
          </div>
        </div>
      </div>
    </article>
  );
}

/** A2: a post with 3 reports (or one the founder hid). No photo, no details. */
function BeingChecked() {
  return (
    <section className="px-side pt-8 pb-10">
      <span className="flex size-12 items-center justify-center rounded-card bg-white text-stone">
        <SearchCheck className="size-7" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h1 className="mt-4 font-display text-h1 font-bold text-ink">This post is being checked.</h1>
      <p className="mt-2 text-ink">It&apos;s hidden for now while the founder takes a look.</p>
      <Link href="/" className="mt-6 inline-flex min-h-11 items-center link">
        See what else has been found
      </Link>
    </section>
  );
}
