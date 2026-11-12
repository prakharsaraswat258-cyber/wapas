import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { after } from "next/server";
import { ArrowLeft, EyeOff, MessageCircleOff, ScanFace, ShieldAlert } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { ChatRoom } from "@/components/chat/ChatRoom";
import { BlockTag } from "@/components/found/BlockTag";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { DeskCard } from "@/components/found/DeskCard";
import { quietLink } from "@/components/claims/styles";
import { BlockButton } from "@/components/safety/BlockButton";
import { ReportButton } from "@/components/safety/ReportButton";
import { logActivity } from "@/lib/activity";
import { markAlertsSeen } from "@/lib/alerts/seen";
import { getAccount } from "@/lib/auth/account";
import { isProfileComplete } from "@/lib/auth/profile";
import { getChat, getMessages, type Chat } from "@/lib/chat/data";
import ChatSkeleton from "./skeleton";
import { isChatOpen, quickReplies } from "@/lib/chat/rules";
import { claimPhotoUrl } from "@/lib/claims/data";
import { nearestDesk } from "@/lib/desks";
import { getReferenceData, photoUrl, type Block, type Category, type Desk } from "@/lib/found/data";
import { myPhotoUrl } from "@/lib/found/mine";
import { ID_CARD_SLUG, myStatusLine, statusLine } from "@/lib/found/present";
import { getReturnForClaim } from "@/lib/returns/data";
import { handoverKey, handoverState, ownerItemNoun } from "@/lib/returns/rules";
import { Handover } from "@/components/returns/Handover";

export const metadata: Metadata = { title: "Chat · Wapas", robots: { index: false } };

// B-1 Chat: the finder and the approved claimant agree where and when to meet
// (rules P1, P2, C6). First names only; text only. Anyone else gets a 404.
// Whether this chat is mine is decided before anything streams, so anyone else
// gets a real 404 (getAccount and getChat are cached; ChatBody reuses them).
export default async function Page(props: PageProps<"/chat/[claimId]">) {
  const { claimId } = await props.params;
  const account = await getAccount();
  if (account && isProfileComplete(account.profile) && !(await getChat(claimId))) notFound();
  return (
    <Suspense fallback={<ChatSkeleton />}>
      <ChatBody {...props} />
    </Suspense>
  );
}

async function ChatBody({ params }: PageProps<"/chat/[claimId]">) {
  const { claimId } = await params;
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <SignInPrompt
        title="Chat"
        message="Sign in to see this chat."
        reason="to see this chat"
        finishing={Boolean(account)}
      />
    );
  }

  const [chat, { blocks, categories, desks }] = await Promise.all([getChat(claimId), getReferenceData()]);
  if (!chat) notFound();
  const block = blocks.find((b) => b.id === chat.block_id) ?? null;
  const category = categories.find((c) => c.id === chat.category_id) ?? null;
  const desk = desks.find((d) => d.id === chat.desk_id) ?? null;
  const handoverDesk = block ? nearestDesk(block, blocks, desks) : null;
  const isIdCard = category?.slug === ID_CARD_SLUG;
  const open = isChatOpen(chat.claim_status, chat.post_status, chat.blocked);
  const back = chat.is_finder ? { href: `/me/found/${chat.short_id}`, label: "Your post" } : { href: "/me?tab=claims", label: "My claims" };

  const [messages, photos, handover] = await Promise.all([
    open ? getMessages(chat.claim_id) : Promise.resolve([]),
    chatPhotos(chat, isIdCard),
    open ? getReturnForClaim(chat.claim_id) : Promise.resolve(null),
    // Opening the chat counts as seeing its alerts; runs alongside the reads.
    markAlertsSeen(account.id, `/chat/${claimId}`),
  ]);
  if (open) {
    // Nobody waits for the log: it is written after the page is sent.
    const userId = account.id;
    const { claim_id, found_post_id } = chat;
    after(() => logActivity(userId, "chat_opened", { claim_id }, { type: "found_post", id: found_post_id }));
  }

  return (
    <article className="flex min-h-[calc(100dvh-var(--spacing-bar)-56px)] flex-col px-side pt-4">
      <Link href={back.href} className="-ml-2 inline-flex min-h-11 items-center gap-1.5 self-start px-2 font-bold text-teal">
        <ArrowLeft className="size-5" strokeWidth={1.75} aria-hidden="true" />
        {back.label}
      </Link>

      <ChatHeader chat={chat} block={block} category={category} isIdCard={isIdCard} photos={photos} />
      <SafetyOptions chat={chat} />

      {open && (
        <Handover
          claimId={chat.claim_id}
          role={chat.is_finder ? "finder" : "owner"}
          otherName={chat.other_first_name}
          myName={account.profile!.first_name ?? "you"}
          itemNoun={ownerItemNoun(category?.slug)}
          state={handoverState(handover)}
        />
      )}

      {open ? (
        <ChatRoom
          claimId={chat.claim_id}
          myId={account.id}
          otherName={chat.other_first_name}
          handoverKey={handoverKey(handover)}
          initialMessages={messages}
          quickReplies={quickReplies({
            blockName: block?.name ?? "Block",
            deskName: handoverDesk?.name ?? null,
            now: new Date(),
          })}
        />
      ) : (
        <ClosedChat chat={chat} block={block} desk={desk} handoverDesk={handoverDesk} />
      )}
    </article>
  );
}

type Photos = { thumb: string | null; full: string | null };

/** Header and ID-card photos. ID cards use short-lived signed URLs that storage allows only for the finder and the approved claimant (rule PO2). */
async function chatPhotos(chat: Chat, isIdCard: boolean): Promise<Photos> {
  if (!chat.photo_is_private) {
    return { thumb: chat.thumb_path ? photoUrl(chat.thumb_path) : null, full: null };
  }
  if (!isIdCard || !isChatOpen(chat.claim_status, chat.post_status, chat.blocked)) return { thumb: null, full: null };
  const [thumb, full] = chat.is_finder
    ? await Promise.all([myPhotoUrl(chat, chat.thumb_path), myPhotoUrl(chat, chat.photo_path)])
    : await Promise.all([
        claimPhotoUrl({ photo_path: chat.thumb_path, photo_is_private: true, status: chat.claim_status }),
        claimPhotoUrl({ photo_path: chat.photo_path, photo_is_private: true, status: chat.claim_status }),
      ]);
  return { thumb, full };
}

/** The item (thumbnail, category, block) and the other person's first name only (rule P1). */
function ChatHeader({
  chat,
  block,
  category,
  isIdCard,
  photos,
}: {
  chat: Chat;
  block: Block | null;
  category: Category | null;
  isIdCard: boolean;
  photos: Photos;
}) {
  const title = isIdCard ? "ID card" : (category?.name ?? "Item");
  return (
    <header className="mt-2 rounded-card border border-line bg-white p-2 pr-3">
      <div className="flex items-center gap-3">
        <span className="flex aspect-[4/3] w-24 shrink-0 items-center justify-center overflow-hidden rounded-[8px] bg-line text-stone">
          {photos.thumb ? (
            // Pre-sized thumbnail: our own storage, or a short-lived signed URL for an ID card.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={photos.thumb} alt="" className="size-full object-cover" />
          ) : isIdCard ? (
            <EyeOff className="size-6" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <CategoryIcon icon={category?.icon ?? "package"} className="size-7" />
          )}
        </span>
        <div className="flex min-w-0 flex-1 flex-col items-start gap-1">
          <h1 className="font-display text-h2 font-bold text-ink">Chat with {chat.other_first_name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-small text-stone">
            {block && <BlockTag name={block.name} size="sm" />}
            <span>{title}</span>
          </p>
        </div>
      </div>

      {isIdCard && photos.full && (
        <details className="mt-2 border-t border-line pt-1">
          <summary className="min-h-11 cursor-pointer py-2.5 font-bold text-teal">See the card</summary>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={photos.full} alt="The ID card that was found" className="aspect-[4/3] w-full rounded-[8px] object-cover" />
        </details>
      )}
      {isIdCard && (
        <p className="mt-2 flex gap-2 border-t border-line pt-2 text-small text-ink">
          <ScanFace className="size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          {chat.is_finder
            ? "Check the face on the card matches the person."
            : `At the handover, ${chat.other_first_name} will check your face against the card.`}
        </p>
      )}
    </header>
  );
}

/** Rules A1, A3: report or block the other person, tucked away under the header. */
function SafetyOptions({ chat }: { chat: Chat }) {
  return (
    <details className="mt-1 self-start">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-small font-bold text-stone [&::-webkit-details-marker]:hidden">
        <ShieldAlert className="size-4" strokeWidth={1.75} aria-hidden="true" />
        Report or block {chat.other_first_name}
      </summary>
      <div className="flex flex-col items-start gap-1 rounded-card border border-line bg-white px-3 py-2">
        <ReportButton target="person" refId={chat.claim_id} label={`Report ${chat.other_first_name}`} />
        {chat.i_blocked ? (
          <BlockButton claimId={chat.claim_id} name={chat.other_first_name} unblock />
        ) : (
          !chat.blocked && <BlockButton claimId={chat.claim_id} name={chat.other_first_name} />
        )}
      </div>
    </details>
  );
}

/** Not approved any more (lapsed, withdrawn), the post was hidden, or a block: say so, with where the item is. */
function ClosedChat({
  chat,
  block,
  desk,
  handoverDesk,
}: {
  chat: Chat;
  block: Block | null;
  desk: Desk | null;
  handoverDesk: Desk | null;
}) {
  const why = chat.i_blocked
    ? `You blocked ${chat.other_first_name}, so this chat has closed.`
    : chat.blocked
      ? "This chat has closed."
      : chat.post_status === "hidden"
      ? "A moderator hid this post."
      : chat.claim_status === "lapsed"
        ? "The handover didn't happen in time, so the claim ended."
        : chat.claim_status === "withdrawn"
          ? "The claim was withdrawn."
          : "The claim has ended.";
  const where = chat.is_finder
    ? myStatusLine(chat.post_status, desk?.name ?? null)
    : block && ["with_finder", "at_desk", "left_in_place"].includes(chat.post_status)
      ? statusLine({ status: chat.post_status }, block, desk)
      : null;

  return (
    <section aria-labelledby="closed-heading" className="mt-6 flex flex-col gap-3 pb-12">
      <h2 id="closed-heading" className="flex items-center gap-2 font-display text-h2 font-bold text-ink">
        <MessageCircleOff className="size-6 text-teal" strokeWidth={1.75} aria-hidden="true" />
        This chat is closed
      </h2>
      <p className="text-ink">{why}</p>
      {where && (
        <p className="text-ink">
          The item now: <strong className="text-teal">{where}</strong>
        </p>
      )}
      {!chat.is_finder && handoverDesk && chat.post_status !== "hidden" && (
        <>
          <p className="text-ink">If it&apos;s yours, the desk can help.</p>
          <DeskCard desk={handoverDesk} />
        </>
      )}
      <Link href={chat.is_finder ? `/me/found/${chat.short_id}` : "/me?tab=claims"} className={quietLink}>
        {chat.is_finder ? "Back to your post" : "Back to my claims"}
      </Link>
    </section>
  );
}
