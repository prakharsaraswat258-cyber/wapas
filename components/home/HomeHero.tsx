import { CircleCheck } from "lucide-react";

// The top of the home page: what this is, in one line, and the real return count.
// Posting and "Lost something?" live in the bottom bar (phones) and header (desktop),
// so they aren't repeated here.
export function HomeHero({ countLine }: { countLine: string | null }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div>
        <p className="font-display text-[28px] leading-[32px] font-bold tracking-[-0.03em] text-ink lg:text-[40px] lg:leading-[44px]">
          Found on campus
        </p>
        <p className="mt-1 text-stone">Lost something? Check here first.</p>
      </div>
      {/* Promise 5: owner-confirmed returns only, the real number, no line at all for 0. */}
      {countLine && (
        <p className="inline-flex items-center gap-1.5 rounded-pill bg-teal-soft py-1 pr-3 pl-2.5 text-small font-bold text-teal">
          <CircleCheck className="size-4 shrink-0" strokeWidth={2} aria-hidden="true" />
          <span data-testid="return-count">{countLine}</span>
        </p>
      )}
    </div>
  );
}
