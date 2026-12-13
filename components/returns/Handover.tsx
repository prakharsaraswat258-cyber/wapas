"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Award, CircleCheck, Hourglass, MessageCircle, ShieldAlert } from "lucide-react";
import {
  confirmReturn,
  disputeReturn,
  markReturned,
  sendThankYou,
  type ReturnActionResult,
} from "@/app/returns/actions";
import { inputClass, quietLink } from "@/components/claims/styles";
import {
  POINTS_LIMITED_LINE,
  THANK_YOU_MAX,
  THANK_YOU_SUGGESTIONS,
  badgeName,
  canSendThankYou,
  cleanThankYou,
  type Handover as HandoverState,
} from "@/lib/returns/rules";

const solidButton =
  "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-pill bg-teal px-4 font-bold text-white disabled:opacity-60";
const outlineButton =
  "inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-4 transition hover:bg-teal-soft active:scale-[0.98] font-bold text-teal disabled:opacity-60";
const card = "rounded-card border border-line bg-white p-4";

type Props = {
  claimId: string;
  role: "finder" | "owner";
  /** The other person's first name. */
  otherName: string;
  /** My first name (the finder is thanked by name). */
  myName: string;
  /** "bottle", "ID card": the owner's word for the item. */
  itemNoun: string;
  state: HandoverState;
  /** Shown outside the chat (F-3, the claim page): a way into it. */
  chatHref?: string;
};

/**
 * "Mark returned" and B-2 Returned (rules RT1-RT4). Either side marks it; it
 * counts only when the owner confirms. The finder then sees the thank-you,
 * points and any badge; the owner can send one short thank-you.
 */
export function Handover(props: Props) {
  return (
    <div data-slot="handover" className="mt-3">
      {props.role === "finder" ? <FinderSide {...props} /> : <OwnerSide {...props} />}
    </div>
  );
}

function useAction() {
  const [result, setResult] = useState<ReturnActionResult | null>(null);
  const [pending, start] = useTransition();
  function run(action: () => Promise<ReturnActionResult>, onOk?: () => void) {
    setResult(null);
    start(async () => {
      const r = await action();
      setResult(r);
      if (r.ok) onOk?.();
    });
  }
  const error = result?.error ? (
    <p role="alert" className="mt-2 text-small font-bold text-alert">
      {result.error}
    </p>
  ) : null;
  return { run, pending, error };
}

function ChatWay({ href, name }: { href?: string; name: string }) {
  if (!href) return null;
  return (
    <Link href={href} className={`${quietLink} mt-1 gap-1.5`}>
      <MessageCircle className="size-4" strokeWidth={1.75} aria-hidden="true" />
      Open the chat with {name}
    </Link>
  );
}

function FinderSide({ claimId, otherName, myName, itemNoun, state, chatHref }: Props) {
  const [confirming, setConfirming] = useState(false);
  const { run, pending, error } = useAction();

  if (state.kind === "returned") {
    return (
      <>
        <ReturnedCard ownerName={otherName} finderName={myName} state={state} />
        <ChatWay href={chatHref} name={otherName} />
      </>
    );
  }

  if (state.kind === "asked") {
    return (
      <section aria-label="Handover" className={card}>
        <p className="flex gap-2 text-ink">
          <Hourglass className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <span>
            Marked as returned. Waiting for <strong>{otherName}</strong> to confirm they got it back.
          </span>
        </p>
        <ChatWay href={chatHref} name={otherName} />
      </section>
    );
  }

  if (state.kind === "disputed") {
    return (
      <section aria-label="Handover" className={card}>
        <p className="flex gap-2 text-ink">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <span>
            {otherName} says they don&apos;t have it yet. We&apos;ve let the founder know; they&apos;ll email you both.
          </span>
        </p>
        <ChatWay href={chatHref} name={otherName} />
      </section>
    );
  }

  return (
    <section aria-label="Handover" className={card}>
      {confirming ? (
        <>
          <p className="text-ink">
            Did you give the {itemNoun} to {otherName}? We&apos;ll ask {otherName} to confirm.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pending} onClick={() => run(() => markReturned(claimId))} className={solidButton}>
              {pending ? "Saving…" : "Yes, it's returned"}
            </button>
            <button type="button" disabled={pending} onClick={() => setConfirming(false)} className={`${quietLink} px-2`}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink">Handed it over?</p>
          <button type="button" onClick={() => setConfirming(true)} className={`${outlineButton} max-w-48`}>
            <CircleCheck className="size-5" strokeWidth={1.75} aria-hidden="true" />
            Mark returned
          </button>
        </div>
      )}
      {error}
      <ChatWay href={chatHref} name={otherName} />
    </section>
  );
}

function OwnerSide({ claimId, otherName, itemNoun, state, chatHref }: Props) {
  const [confirming, setConfirming] = useState<"got_it" | "not_yet" | null>(null);
  const { run, pending, error } = useAction();
  const done = () => setConfirming(null);

  if (state.kind === "returned") {
    return (
      <>
        <ThankYou claimId={claimId} finderName={otherName} sent={state.thankYou} />
        <ChatWay href={chatHref} name={otherName} />
      </>
    );
  }

  if (confirming === "not_yet") {
    return (
      <section aria-label="Handover" className={card}>
        <p className="text-ink">
          Don&apos;t have it yet? We&apos;ll let the founder know, and they&apos;ll email you both to sort it out.
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={pending} onClick={() => run(() => disputeReturn(claimId), done)} className={outlineButton}>
            {pending ? "Sending…" : "Yes, tell the founder"}
          </button>
          <button type="button" disabled={pending} onClick={done} className={`${quietLink} px-2`}>
            Cancel
          </button>
        </div>
        {error}
      </section>
    );
  }

  if (state.kind === "asked") {
    return (
      <section aria-labelledby="got-it-heading" className="rounded-card border-[1.5px] border-teal bg-white p-4">
        <h2 id="got-it-heading" className="font-display text-h3 font-bold text-ink">
          {otherName} says your {itemNoun} is back with you. Got it back?
        </h2>
        <div className="mt-3 flex gap-2">
          <button type="button" disabled={pending} onClick={() => run(() => confirmReturn(claimId))} className={solidButton}>
            {pending ? "Saving…" : "Got it back"}
          </button>
          <button type="button" disabled={pending} onClick={() => setConfirming("not_yet")} className={outlineButton}>
            Not yet
          </button>
        </div>
        {error}
        <ChatWay href={chatHref} name={otherName} />
      </section>
    );
  }

  if (state.kind === "disputed") {
    return (
      <section aria-label="Handover" className={card}>
        <p className="flex gap-2 text-ink">
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
          <span>We&apos;ve let the founder know; they&apos;ll email you both.</span>
        </p>
        <button type="button" disabled={pending} onClick={() => run(() => confirmReturn(claimId))} className={`${quietLink} mt-1`}>
          {pending ? "Saving…" : "Got it back after all"}
        </button>
        {error}
        <ChatWay href={chatHref} name={otherName} />
      </section>
    );
  }

  return (
    <section aria-label="Handover" className={card}>
      {confirming === "got_it" ? (
        <>
          <p className="text-ink">
            Got your {itemNoun} back from {otherName}? This tells {otherName} and counts the return.
          </p>
          <div className="mt-3 flex gap-2">
            <button type="button" disabled={pending} onClick={() => run(() => markReturned(claimId), done)} className={solidButton}>
              {pending ? "Saving…" : "Yes, got it back"}
            </button>
            <button type="button" disabled={pending} onClick={done} className={`${quietLink} px-2`}>
              Cancel
            </button>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3">
          <p className="text-ink">Got it back?</p>
          <button type="button" onClick={() => setConfirming("got_it")} className={`${outlineButton} max-w-48`}>
            <CircleCheck className="size-5" strokeWidth={1.75} aria-hidden="true" />
            I got it back
          </button>
        </div>
      )}
      {error}
      <ChatWay href={chatHref} name={otherName} />
    </section>
  );
}

/** B-2 for the finder: the thank-you moment. Calm, warm, no confetti. */
function ReturnedCard({
  ownerName,
  finderName,
  state,
}: {
  ownerName: string;
  finderName: string;
  state: Extract<HandoverState, { kind: "returned" }>;
}) {
  return (
    <section aria-labelledby="returned-heading" className="relative overflow-hidden rounded-card bg-teal px-4 pt-5 pb-4 text-white">
      <span
        aria-hidden="true"
        className="absolute top-3 -right-1 inline-flex h-8 -rotate-3 items-center gap-2 bg-lime pr-4 pl-3.5 font-display text-small font-bold text-ink [clip-path:polygon(10px_0,100%_0,100%_100%,10px_100%,0_50%)]"
      >
        <span className="size-1.5 rounded-pill bg-ink/70" />
        Returned
      </span>
      <p id="returned-heading" className="pr-28 text-white/90">
        {ownerName} got it back.
      </p>
      <p className="mt-1 font-display text-h1 font-bold">Thank you, {finderName}.</p>

      {state.thankYou && (
        <figure className="mt-4 rounded-card bg-white px-4 py-3 text-ink">
          <blockquote className="font-display text-h3 font-bold break-words">&ldquo;{state.thankYou}&rdquo;</blockquote>
          <figcaption className="mt-1 text-small text-stone">{ownerName}</figcaption>
        </figure>
      )}

      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-3 border-t border-white/25 pt-3">
        {state.points > 0 ? (
          <p className="flex items-baseline gap-2">
            <span className="font-display text-number font-bold">+{state.points}</span>
            <span>points</span>
          </p>
        ) : (
          <p className="text-small">{POINTS_LIMITED_LINE}</p>
        )}
        {state.badge && (
          <p className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-pill bg-lime text-ink">
              <Award className="size-5" strokeWidth={1.75} aria-hidden="true" />
            </span>
            <span>
              <span className="block text-small text-white/80">New badge</span>
              <span className="font-bold">{badgeName(state.badge)}</span>
            </span>
          </p>
        )}
      </div>
    </section>
  );
}

/** B-2 for the owner: glad it's back, and an optional short thank-you. */
function ThankYou({ claimId, finderName, sent }: { claimId: string; finderName: string; sent: string | null }) {
  const [text, setText] = useState("");
  const [skipped, setSkipped] = useState(false);
  const { run, pending, error } = useAction();
  const clean = cleanThankYou(text);

  return (
    <section aria-labelledby="back-heading" className={card}>
      <h2 id="back-heading" className="flex items-center gap-2 font-display text-h2 font-bold text-ink">
        <CircleCheck className="size-6 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        Glad it&apos;s back with you.
      </h2>

      {sent ? (
        <p className="mt-2 text-ink">
          You told {finderName}: <span className="font-bold">&ldquo;{sent}&rdquo;</span>
        </p>
      ) : skipped ? (
        <button type="button" onClick={() => setSkipped(false)} className={`${quietLink} mt-1`}>
          Say thanks to {finderName}
        </button>
      ) : (
        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (canSendThankYou(text)) run(() => sendThankYou(claimId, text));
          }}
        >
          <label htmlFor="thank-you" className="block font-bold text-ink">
            Say thanks to {finderName}
          </label>
          <ul aria-label="Suggestions" className="mt-2 flex flex-wrap gap-2">
            {THANK_YOU_SUGGESTIONS.map((s) => (
              <li key={s}>
                <button
                  type="button"
                  onClick={() => setText(s)}
                  className="min-h-10 rounded-pill border-[1.5px] border-dashed border-teal bg-white px-3 text-small font-bold text-teal"
                >
                  {s}
                </button>
              </li>
            ))}
          </ul>
          <input
            id="thank-you"
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={THANK_YOU_MAX + 20}
            placeholder={`A few words for ${finderName}`}
            aria-describedby="thank-you-count"
            className={inputClass}
          />
          <p id="thank-you-count" className={`mt-1 text-small ${clean.length > THANK_YOU_MAX ? "font-bold text-alert" : "text-stone"}`}>
            {clean.length} / {THANK_YOU_MAX}
          </p>
          <div className="mt-2 flex items-center gap-3">
            <button type="submit" disabled={pending || !canSendThankYou(text)} className={`${solidButton} max-w-40 disabled:bg-line disabled:text-stone disabled:opacity-100`}>
              {pending ? "Sending…" : "Send"}
            </button>
            <button type="button" onClick={() => setSkipped(true)} className={`${quietLink} px-2`}>
              Not now
            </button>
          </div>
          {error}
        </form>
      )}
    </section>
  );
}
