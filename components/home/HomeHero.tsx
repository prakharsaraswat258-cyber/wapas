import Link from "next/link";
import { ArrowRight, BellRing, CircleCheck, Plus } from "lucide-react";

// The top of the home page. The survey's two jobs, side by side: the finder
// ("where do I take it?") and the owner ("is it here?"). The finder comes first;
// the brand idea is that returning takes a minute.
export function HomeHero({ countLine }: { countLine: string | null }) {
  return (
    <div className="flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between lg:gap-10">
      <div className="max-w-[34rem]">
        <p className="eyebrow">Campus lost and found</p>
        <p className="mt-2 font-display text-[30px] leading-[34px] font-bold tracking-[-0.03em] text-ink md:text-hero-lg">
          Found it? <span className="text-teal">Return it in a minute.</span>
        </p>
        <p className="mt-2 text-stone md:mt-3 md:text-h3">
          Lost something? Look here first. No sign-up needed to look.
        </p>
        {/* Promise 5: owner-confirmed returns only, the real number, no line at all for 0. */}
        {countLine && (
          <p className="mt-4 inline-flex items-center gap-2 rounded-pill bg-teal-soft py-1.5 pr-4 pl-3 font-bold text-teal">
            <CircleCheck className="size-5 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            <span data-testid="return-count">{countLine}</span>
          </p>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:w-[26rem] lg:shrink-0">
        <Link
          href="/found/new"
          className="card-link group flex flex-col justify-between gap-4 rounded-card bg-teal p-4 text-white lg:p-5"
        >
          <span className="flex size-10 items-center justify-center rounded-pill bg-white/15">
            <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
          </span>
          <span>
            <span className="block font-display text-h3 font-bold">Found something?</span>
            <span className="mt-0.5 flex items-center gap-1 text-small text-white/85">
              Post it in a minute
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                strokeWidth={2}
                aria-hidden="true"
              />
            </span>
          </span>
        </Link>
        <Link
          href="/lost/new"
          className="card-link group flex flex-col justify-between gap-4 rounded-card border border-line bg-white p-4 text-ink lg:p-5"
        >
          <span className="flex size-10 items-center justify-center rounded-pill bg-teal-soft text-teal">
            <BellRing className="size-5" strokeWidth={1.75} aria-hidden="true" />
          </span>
          <span>
            <span className="block font-display text-h3 font-bold">Lost something?</span>
            <span className="mt-0.5 flex items-center gap-1 text-small text-stone">
              Get told when it turns up
              <ArrowRight
                className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
                strokeWidth={2}
                aria-hidden="true"
              />
            </span>
          </span>
        </Link>
      </div>
    </div>
  );
}
