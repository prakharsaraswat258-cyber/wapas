// The claim state machine (rules C1, C2, C3). Pure, so the pages and the tests
// share one answer. The database functions (submit_claim, approve_claim, ...)
// enforce the same rules again; this module decides what the screens offer.

import { claimPauseEnds, claimRejectionWindowStart, isClaimPaused } from "@/lib/rules/time";

export const CLAIM_STATUSES = [
  "pending",
  "follow_up_asked",
  "approved",
  "rejected",
  "declined",
  "withdrawn",
  "lapsed",
] as const;
export type ClaimStatus = (typeof CLAIM_STATUSES)[number];

/** Waiting for the finder (or for the claimant's follow-up answer). */
export const OPEN_CLAIM_STATUSES = ["pending", "follow_up_asked"] as const;
/** Still alive on the item: open, or approved. */
export const LIVE_CLAIM_STATUSES = [...OPEN_CLAIM_STATUSES, "approved"] as const;

/** C1: the first claim and one retry. */
export const MAX_ATTEMPTS = 2;
/** C2: more than this many open claims at once is refused (so the 4th is). */
export const MAX_OPEN_CLAIMS = 3;
/** C2: this many rejections in 30 days pauses claiming. */
export const MAX_RECENT_REJECTIONS = 5;

export const ANSWER_MAX = 120;
export const NOTE_MAX = 200;
export const FOLLOW_UP_MAX = 120;

export function isOpenClaim(status: string): boolean {
  return (OPEN_CLAIM_STATUSES as readonly string[]).includes(status);
}

export function isLiveClaim(status: string): boolean {
  return (LIVE_CLAIM_STATUSES as readonly string[]).includes(status);
}

type MyClaimOnItem = { status: string; attempt: number; created_at: string };

/** Where I stand on one item, from my claims on it. */
export type Standing<C> =
  | { kind: "live"; claim: C }
  | { kind: "can_claim"; attempt: 1 | 2; previous: C | null }
  | { kind: "tried_twice"; last: C };

export function standingOnItem<C extends MyClaimOnItem>(claims: C[]): Standing<C> {
  const newestFirst = [...claims].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const live = newestFirst.find((c) => isLiveClaim(c.status));
  if (live) return { kind: "live", claim: live };
  // Rejected and withdrawn claims use up an attempt. A claim declined because the
  // item moved (or went to someone else), or one that timed out (lapsed, phase
  // 10), doesn't: that wasn't the owner's try.
  const used = newestFirst.filter((c) => c.status !== "declined" && c.status !== "lapsed").length;
  if (used >= MAX_ATTEMPTS) return { kind: "tried_twice", last: newestFirst[0] };
  return { kind: "can_claim", attempt: used === 0 ? 1 : 2, previous: newestFirst[0] ?? null };
}

/** My claims anywhere, for the limit check. */
type AnyClaim = { status: string; decided_at: string | null };

export type LimitCheck =
  | { kind: "ok" }
  /** Already paused: wait until then. */
  | { kind: "paused"; until: Date }
  /** This claim would break a limit: pause starts now. */
  | { kind: "limit_reached"; until: Date; reason: "open_claims" | "rejections" };

export function checkClaimLimits(
  { claims, pausedUntil }: { claims: AnyClaim[]; pausedUntil: string | null },
  now: Date,
): LimitCheck {
  if (isClaimPaused(pausedUntil, now)) return { kind: "paused", until: new Date(pausedUntil!) };
  const open = claims.filter((c) => isOpenClaim(c.status)).length;
  if (open >= MAX_OPEN_CLAIMS) return { kind: "limit_reached", until: claimPauseEnds(now), reason: "open_claims" };
  const since = claimRejectionWindowStart(now).getTime();
  const rejected = claims.filter(
    (c) => c.status === "rejected" && c.decided_at !== null && new Date(c.decided_at).getTime() > since,
  ).length;
  if (rejected >= MAX_RECENT_REJECTIONS) {
    return { kind: "limit_reached", until: claimPauseEnds(now), reason: "rejections" };
  }
  return { kind: "ok" };
}

/** What the finder may do with a claim, given the post's status. */
export type FinderAction = "approve" | "reject" | "ask_follow_up";

export function finderActions(
  claim: { status: string; follow_up_question: string | null },
  postStatus: string,
): FinderAction[] {
  if (postStatus !== "with_finder" || !isOpenClaim(claim.status)) return [];
  const actions: FinderAction[] = ["approve", "reject"];
  if (claim.status === "pending" && claim.follow_up_question === null) actions.push("ask_follow_up");
  return actions;
}

/** The claimant may answer the follow-up once, and withdraw while it's open. */
export function canAnswerFollowUp(claim: { status: string; follow_up_answer: string | null }): boolean {
  return claim.status === "follow_up_asked" && claim.follow_up_answer === null;
}

export function canWithdraw(claim: { status: string }): boolean {
  return isOpenClaim(claim.status);
}

/**
 * Rule C3: approving one claim declines every other open claim on the item.
 * Already-decided claims keep their status.
 */
export function afterApproval<C extends { id: string; status: string }>(claims: C[], approvedId: string): C[] {
  const approved = claims.find((c) => c.id === approvedId);
  if (!approved || !isOpenClaim(approved.status)) throw new Error("Only an open claim can be approved");
  return claims.map((c) => {
    if (c.id === approvedId) return { ...c, status: "approved" };
    if (isOpenClaim(c.status)) return { ...c, status: "declined" };
    return c;
  });
}
