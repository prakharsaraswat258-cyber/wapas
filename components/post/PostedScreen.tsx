import Link from "next/link";
import { Share2 } from "lucide-react";
import { AlertsPrompt } from "@/components/alerts/AlertsPrompt";
import { BlockTag } from "@/components/found/BlockTag";
import { secondsLabel } from "@/lib/rules/post-timer";
import type { Handover } from "@/lib/found/post-rules";

/** F-2 Posted: an honest "Posted in N seconds", a thank-you, and what happens next. */
export function PostedScreen({
  seconds,
  firstName,
  signedInDuringPost,
  status,
  deskName,
  blockName,
  shareUrl,
  itemPath,
  toldLine,
}: {
  seconds: number;
  firstName: string;
  signedInDuringPost: boolean;
  status: Handover;
  deskName: string | null;
  blockName: string;
  shareUrl: string;
  itemPath: string;
  /** "We've told 1 person who lost a bottle near here." (rule L4); null when nobody. */
  toldLine: string | null;
}) {
  const next =
    status === "at_desk" && deskName
      ? `The owner will be sent to ${deskName}.`
      : status === "left_in_place"
        ? "The owner will be sent to where you left it."
        : "We'll tell you when someone claims it.";

  return (
    <section className="px-side pt-10 pb-12" aria-live="polite">
      <BlockTag name={blockName} className="-rotate-3" />
      <h1 className="mt-6 font-display text-h2 font-bold text-ink">
        Posted in <span className="block text-[56px] leading-[60px] tracking-[-0.02em] text-teal">{secondsLabel(seconds)}.</span>
      </h1>
      <p className="mt-2 font-display text-h2 font-bold text-ink">Thank you, {firstName}.</p>
      {signedInDuringPost && <p className="mt-1 text-small text-stone">Timer doesn&apos;t count signing in.</p>}
      <p className="mt-6 text-body text-ink">{next}</p>
      {toldLine && (
        <p data-testid="told-line" className="mt-3 rounded-card bg-teal px-4 py-3 font-bold text-white">
          {toldLine}
        </p>
      )}
      {status === "with_finder" && (
        <div className="mt-4 empty:hidden">
          <AlertsPrompt line="Turn on alerts so you see claims" />
        </div>
      )}

      <div className="mt-8 flex flex-col gap-3">
        <a
          href={shareUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 w-full items-center justify-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
        >
          <Share2 className="size-5" strokeWidth={1.75} aria-hidden="true" />
          Share to WhatsApp
        </a>
        <Link
          href={itemPath}
          className="flex min-h-13 w-full items-center justify-center rounded-pill bg-lime px-5 font-display text-h3 font-bold text-ink"
        >
          Done
        </Link>
      </div>
    </section>
  );
}
