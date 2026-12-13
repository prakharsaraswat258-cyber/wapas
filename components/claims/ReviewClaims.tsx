"use client";

import { useState, useTransition } from "react";
import { History, KeyRound, MessageCircleQuestion } from "lucide-react";
import { approveClaim, askFollowUp, dropAtNearestDesk, rejectClaim, type ActionResult } from "@/app/claims/actions";
import { ChatLink } from "@/components/chat/ChatLink";
import { BlockButton } from "@/components/safety/BlockButton";
import { ReportButton } from "@/components/safety/ReportButton";
import type { ClaimOnMyPost } from "@/lib/claims/data";
import { finderClaimLabel } from "@/lib/claims/present";
import { FOLLOW_UP_MAX, finderActions, isOpenClaim } from "@/lib/claims/rules";
import { inputClass, quietLink, secondaryButton } from "./styles";

const approveButton =
  "inline-flex min-h-11 flex-1 items-center justify-center rounded-pill bg-teal px-4 font-bold text-white disabled:opacity-60";
const rejectButton =
  "inline-flex min-h-11 flex-1 items-center justify-center rounded-pill border-[1.5px] border-teal bg-white px-4 transition hover:bg-teal-soft active:scale-[0.98] font-bold text-teal disabled:opacity-60";

/**
 * F-3 review (rules C1, C3). Open claims side by side: a swipe row on a phone,
 * two columns wide on a desktop. The finder's own answer stays pinned above,
 * so each card is a quick compare.
 */
export function ReviewClaims({
  postId,
  postStatus,
  claims,
  isIdCard,
  idInitial,
  myAnswer,
  deskName,
  closesOn,
  timeAgoById,
}: {
  postId: string;
  postStatus: string;
  claims: ClaimOnMyPost[];
  isIdCard: boolean;
  idInitial: string | null;
  myAnswer: string | null;
  /** The block's nearest listed desk, for "Can't tell?". */
  deskName: string | null;
  /** closes_at, already formatted in Kolkata. */
  closesOn: string;
  /** "5 minutes ago" per claim, worked out on the server. */
  timeAgoById: Record<string, string>;
}) {
  const open = claims.filter((c) => isOpenClaim(c.status));
  const approved = claims.find((c) => c.status === "approved") ?? null;
  const earlier = claims.filter((c) => !isOpenClaim(c.status) && c.status !== "approved");
  const compareTo = isIdCard ? `The name starts with ${idInitial ?? "?"}. Check it against the card.` : myAnswer;

  return (
    <section aria-labelledby="claims-heading" className="mt-6">
      <h2 id="claims-heading" className="font-display text-h2 font-bold text-ink">
        {approved ? "Claims" : open.length === 0 ? "No claims yet" : open.length === 1 ? "1 claim" : `${open.length} claims`}
      </h2>

      {approved && (
        <div className="mt-2 flex flex-col items-start gap-3">
          <p className="text-ink">
            You said it&apos;s <strong>{approved.claimant_first_name}</strong>&apos;s. We&apos;ve told them, and anyone
            else who claimed it. Next, agree where to meet.
          </p>
          <ChatLink claimId={approved.id} name={approved.claimant_first_name} />
        </div>
      )}

      {!approved && open.length === 0 && postStatus === "with_finder" && (
        <div className="mt-2 flex flex-col gap-3">
          <p className="text-ink">We&apos;ll tell you as soon as someone claims it. It stays up until {closesOn}.</p>
          {deskName && <DropAtDesk postId={postId} deskName={deskName} label={`Drop it at ${deskName} instead`} />}
        </div>
      )}

      {open.length > 0 && (
        <>
          {compareTo && (
            <p className="mt-3 flex items-start gap-2 rounded-card bg-teal px-4 py-3 text-white">
              <KeyRound className="mt-0.5 size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>
                {isIdCard ? compareTo : <>Your answer: <strong>{compareTo}</strong></>}
              </span>
            </p>
          )}
          {open.length > 1 && <p className="mt-3 text-small text-stone">Swipe to compare. Approving one politely declines the others.</p>}
          <ul
            aria-label="Claims to review"
            className="-mx-side mt-3 flex snap-x snap-mandatory scroll-px-side gap-3 overflow-x-auto px-side pb-2 [scrollbar-width:thin]"
          >
            {open.map((claim, index) => (
              <li
                key={claim.id}
                aria-label={`Claim ${index + 1} of ${open.length}, from ${claim.claimant_first_name}`}
                className={`shrink-0 snap-start ${open.length > 1 ? "w-[84%] md:w-[calc(50%-6px)]" : "w-full"}`}
              >
                <ClaimCard claim={claim} postStatus={postStatus} isIdCard={isIdCard} when={timeAgoById[claim.id] ?? ""} />
              </li>
            ))}
          </ul>
          {deskName && (
            <div className="mt-2">
              <p className="text-small text-stone">Can&apos;t tell whose it is?</p>
              <DropAtDesk postId={postId} deskName={deskName} label={`Drop it at ${deskName} and switch to “At desk”`} />
            </div>
          )}
        </>
      )}

      {earlier.length > 0 && (
        <details className="mt-6">
          <summary className="min-h-11 cursor-pointer py-2 text-small font-bold text-teal">
            Earlier claims ({earlier.length})
          </summary>
          <ul className="flex flex-col gap-2">
            {earlier.map((c) => (
              <li key={c.id} className="rounded-card border border-line bg-white px-3 py-2 text-small">
                <span className="font-bold text-ink">{c.claimant_first_name}</span>
                <span className="text-stone">: {c.answer}. {finderClaimLabel(c)}.</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function ClaimCard({
  claim,
  postStatus,
  isIdCard,
  when,
}: {
  claim: ClaimOnMyPost;
  postStatus: string;
  isIdCard: boolean;
  when: string;
}) {
  const actions = finderActions(claim, postStatus);
  const [confirming, setConfirming] = useState<"approve" | "reject" | null>(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  function run(action: () => Promise<ActionResult>) {
    setResult(null);
    start(async () => {
      const r = await action();
      setResult(r);
      if (r.ok) {
        setConfirming(null);
        setAsking(false);
      }
    });
  }

  return (
    <article className="flex h-full flex-col rounded-card border border-line bg-white p-4">
      <header className="flex items-baseline justify-between gap-2">
        <h3 className="font-bold text-ink">{claim.claimant_first_name}</h3>
        <span className="shrink-0 text-small text-stone">{when}</span>
      </header>
      <p className="text-small text-teal">
        {finderClaimLabel(claim)}
        {claim.attempt === 2 ? ". Second try" : ""}
      </p>

      <p className="mt-3 text-small text-stone">{isIdCard ? "Name on the card" : "Their answer"}</p>
      <p className="font-display text-h2 font-bold break-words text-ink">{claim.answer}</p>
      {claim.note && <p className="mt-2 text-ink">&ldquo;{claim.note}&rdquo;</p>}

      {claim.written_before && (
        <div data-testid="written-before" className="mt-3 rounded-card border-[1.5px] border-teal p-3">
          <p className="inline-flex items-center gap-1.5 rounded-pill bg-lime px-2.5 py-0.5 text-small font-bold text-ink">
            <History className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            Written before they saw your photo
          </p>
          <p className="mt-2 text-small text-stone">From the lost report they saved:</p>
          <p className="break-words text-ink">&ldquo;{claim.written_before}&rdquo;</p>
        </div>
      )}

      {claim.follow_up_question && (
        <div className="mt-3 rounded-card bg-paper p-3">
          <p className="flex gap-1.5 text-small text-stone">
            <MessageCircleQuestion className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            You asked: {claim.follow_up_question}
          </p>
          <p className="mt-1 text-ink">{claim.follow_up_answer ?? "No answer yet."}</p>
        </div>
      )}

      <div className="mt-auto pt-4">
        {actions.length > 0 && confirming === null && !asking && (
          <>
            <div className="flex gap-2">
              <button type="button" onClick={() => setConfirming("approve")} className={approveButton}>
                Approve
              </button>
              <button type="button" onClick={() => setConfirming("reject")} className={rejectButton}>
                Reject
              </button>
            </div>
            {actions.includes("ask_follow_up") && (
              <button type="button" onClick={() => setAsking(true)} className={`${quietLink} text-small`}>
                Ask one follow-up
              </button>
            )}
          </>
        )}

        {confirming && (
          <div className="flex flex-col gap-2">
            <p className="text-small text-ink">
              {confirming === "approve"
                ? `Give it to ${claim.claimant_first_name}? Anyone else who claimed it is told kindly.`
                : `Tell ${claim.claimant_first_name} it's not theirs? We'll say it kindly.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={pending}
                onClick={() => run(() => (confirming === "approve" ? approveClaim(claim.id) : rejectClaim(claim.id)))}
                className={confirming === "approve" ? approveButton : rejectButton}
              >
                {pending ? "Saving…" : confirming === "approve" ? "Yes, it's theirs" : "Yes, not theirs"}
              </button>
              <button type="button" disabled={pending} onClick={() => setConfirming(null)} className={`${quietLink} px-2 text-small`}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {asking && (
          <form
            onSubmit={(event) => {
              event.preventDefault();
              run(() => askFollowUp(claim.id, question));
            }}
          >
            <label htmlFor={`follow-up-${claim.id}`} className="block text-small font-bold text-ink">
              Your one follow-up question
            </label>
            <input
              id={`follow-up-${claim.id}`}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={FOLLOW_UP_MAX}
              placeholder="What's written on the inside?"
              required
              className={inputClass}
            />
            <div className="mt-2 flex gap-2">
              <button type="submit" disabled={pending || !question.trim()} className={secondaryButton}>
                {pending ? "Sending…" : "Ask"}
              </button>
              <button type="button" onClick={() => setAsking(false)} className={`${quietLink} px-2 text-small`}>
                Cancel
              </button>
            </div>
          </form>
        )}

        <p aria-live="polite" className="mt-2 min-h-5 text-small">
          {result?.error && <span className="font-bold text-alert">{result.error}</span>}
          {result?.message && <span className="text-teal">{result.message}</span>}
        </p>

        {/* Rules A1, A3: something off about this claim? */}
        <div className="mt-2 flex flex-col items-start gap-0 border-t border-line pt-1">
          <ReportButton target="claim" refId={claim.id} label="Report this claim" />
          <BlockButton claimId={claim.id} name={claim.claimant_first_name} />
        </div>
      </div>
    </article>
  );
}

function DropAtDesk({ postId, deskName, label }: { postId: string; deskName: string; label: string }) {
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [pending, start] = useTransition();

  if (!confirming) {
    return (
      <button type="button" onClick={() => setConfirming(true)} className={`${quietLink} text-left`}>
        {label}
      </button>
    );
  }
  return (
    <div className="mt-2 rounded-card border border-line bg-white p-4">
      <p className="text-ink">
        Hand it in at {deskName}, then tap below. Anyone waiting on a claim is told to collect it there with their ID.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => setResult(await dropAtNearestDesk(postId)))}
          className={secondaryButton}
        >
          {pending ? "Saving…" : `I've left it at ${deskName}`}
        </button>
        <button type="button" onClick={() => setConfirming(false)} className={`${quietLink} text-small`}>
          Cancel
        </button>
      </div>
      {result?.error && (
        <p role="alert" className="mt-2 text-small font-bold text-alert">
          {result.error}
        </p>
      )}
    </div>
  );
}
