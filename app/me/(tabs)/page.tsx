import type { Metadata } from "next";
import Link from "next/link";
import { Settings } from "lucide-react";
import { SignInPrompt } from "@/components/auth/SignInPrompt";
import { PostItLink } from "@/components/found/PostItLink";
import { ChatLink } from "@/components/chat/ChatLink";
import { MyClaimRow } from "@/components/me/MyClaimRow";
import { MyPostRow } from "@/components/me/MyPostRow";
import { getAccount } from "@/lib/auth/account";
import { getMyChats } from "@/lib/chat/data";
import { getMyClaims } from "@/lib/claims/data";
import { isProfileComplete } from "@/lib/auth/profile";
import { getReferenceData } from "@/lib/found/data";
import { getMyPosts } from "@/lib/found/mine";
import { getMyPoints } from "@/lib/returns/data";
import { PointsTab } from "@/components/me/PointsTab";
import { MoreLinks } from "@/components/shell/MoreLinks";
import { LostReportsTab } from "@/components/me/LostReportsTab";
import { getMyLostMatches, getMyLostReports } from "@/lib/lost/data";

export const metadata: Metadata = { title: "Me · Wapas" };

// Short labels so all four fit on a phone; each tab's heading has the full name.
const tabs = [
  { id: "found", label: "Found", href: "/me" },
  { id: "lost", label: "Lost", href: "/me?tab=lost" },
  { id: "claims", label: "Claims", href: "/me?tab=claims" },
  { id: "points", label: "Points", href: "/me?tab=points" },
] as const;

export default async function Page({ searchParams }: PageProps<"/me">) {
  const { tab: tabParam } = await searchParams;
  const tab =
    tabParam === "claims" ? "claims" : tabParam === "points" ? "points" : tabParam === "lost" ? "lost" : "found";
  const account = await getAccount();
  if (!account || !isProfileComplete(account.profile)) {
    return (
      <>
        <SignInPrompt
          title="Me"
          message="Sign in to see your posts and claims."
          reason="to see your posts and claims"
          finishing={Boolean(account)}
        />
        <div className="px-side pb-12">
          <MoreLinks />
        </div>
      </>
    );
  }

  const [posts, claims, chats, { blocks, categories, desks }, points, lostReports, lostMatches] = await Promise.all([
    tab === "found" ? getMyPosts(account.id) : Promise.resolve([]),
    tab === "claims" ? getMyClaims() : Promise.resolve([]),
    getMyChats(),
    getReferenceData(),
    tab === "points" ? getMyPoints(account.id) : Promise.resolve(null),
    tab === "lost" ? getMyLostReports(account.id) : Promise.resolve([]),
    tab === "lost" ? getMyLostMatches() : Promise.resolve([]),
  ]);
  // Open chats (approved claims), so each row can link straight to its chat.
  const chatByClaim = new Map(chats.filter((c) => !c.is_finder).map((c) => [c.claim_id, c]));
  const chatByPost = new Map(chats.filter((c) => c.is_finder).map((c) => [c.found_post_id, c]));
  const now = new Date();

  return (
    <section className="px-side pt-8 pb-12 lg:pt-12">
      <div className="flex items-start justify-between gap-3">
        <h1 className="font-display text-h1 font-bold text-ink">Hi, {account.profile!.first_name}</h1>
        <Link
          href="/me/settings"
          className="-mr-2 flex min-h-11 items-center gap-1.5 rounded-pill px-3 font-bold text-teal transition-colors hover:bg-teal-soft"
        >
          <Settings className="size-5" strokeWidth={1.75} aria-hidden="true" />
          Settings
        </Link>
      </div>
      <nav aria-label="Me" className="mt-6 flex gap-1 rounded-pill border border-line bg-white p-1">
        {tabs.map((t) => (
          <Link
            key={t.id}
            href={t.href}
            aria-current={tab === t.id ? "page" : undefined}
            className={`flex min-h-11 flex-auto items-center justify-center rounded-pill px-3 text-small font-bold whitespace-nowrap ${
              tab === t.id ? "bg-teal text-white" : "text-teal transition-colors hover:bg-teal-soft"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>

      {tab === "lost" ? (
        <LostReportsTab
          reports={lostReports}
          matches={lostMatches}
          blocks={blocks}
          categories={categories}
          desks={desks}
          now={now}
        />
      ) : tab === "points" && points ? (
        <PointsTab data={points} blocks={blocks} categories={categories} />
      ) : tab === "claims" ? (
        <>
          <h2 className="mt-6 font-display text-h2 font-bold text-ink">My claims</h2>
          {claims.length === 0 ? (
            <>
              <p className="mt-1 text-stone">No claims yet. Lost something? See what&apos;s been found.</p>
              <Link href="/" className="mt-4 inline-flex min-h-11 items-center btn-secondary">
                See found items
              </Link>
            </>
          ) : (
            <ul aria-label="My claims" className="mt-3 flex flex-col gap-3">
              {claims.map((claim) => {
                const chat = chatByClaim.get(claim.id);
                return (
                  <li key={claim.id} className="flex flex-col gap-2">
                    <MyClaimRow
                      claim={claim}
                      block={blocks.find((b) => b.id === claim.block_id) ?? null}
                      category={categories.find((c) => c.id === claim.category_id) ?? null}
                      now={now}
                    />
                    {chat && <ChatLink claimId={chat.claim_id} name={chat.other_first_name} unread={chat.unread} className="self-start" />}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <>
          <h2 className="mt-6 font-display text-h2 font-bold text-ink">Found by me</h2>
          {posts.length === 0 ? (
            <>
              <p className="mt-1 text-stone">Nothing here yet. Found something? Post it in a minute.</p>
              <div className="mt-4">
                <PostItLink />
              </div>
            </>
          ) : (
            <ul aria-label="Found by me" className="mt-3 flex flex-col gap-3">
              {posts.map((post) => {
                const chat = chatByPost.get(post.id);
                return (
                  <li key={post.id} className="flex flex-col gap-2">
                    <MyPostRow
                      post={post}
                      block={blocks.find((b) => b.id === post.block_id) ?? null}
                      category={categories.find((c) => c.id === post.category_id) ?? null}
                      desk={desks.find((d) => d.id === post.desk_id) ?? null}
                      now={now}
                    />
                    {chat && <ChatLink claimId={chat.claim_id} name={chat.other_first_name} unread={chat.unread} className="self-start" />}
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
      <MoreLinks />
    </section>
  );
}
