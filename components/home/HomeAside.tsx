import Link from "next/link";
import { ArrowRight, MapPinned } from "lucide-react";

/** Desktop side column, and the bottom of the feed on phones: where to hand things in, and how it works. */
export function HandInCard() {
  return (
    <Link
      href="/desks"
      className="card-link group flex items-start gap-3 rounded-card border border-line bg-white p-4"
    >
      <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-teal-soft text-teal">
        <MapPinned className="size-5" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="min-w-0">
        <span className="block font-display text-h3 font-bold text-ink">Not sure where to take it?</span>
        <span className="mt-0.5 flex items-center gap-1 text-small text-teal">
          See the desks, block by block
          <ArrowRight
            className="size-4 transition-transform duration-200 group-hover:translate-x-0.5"
            strokeWidth={2}
            aria-hidden="true"
          />
        </span>
      </span>
    </Link>
  );
}

const steps = [
  { title: "Snap it", body: "One photo, the block, where you found it." },
  { title: "Choose where it waits", body: "Keep it, hand it to a desk, or leave it." },
  { title: "The owner answers a check", body: "So you're never the suspect." },
];

export function HowItWorksCard() {
  return (
    <section aria-labelledby="how-heading" className="rounded-card border border-line bg-white p-4">
      <h2 id="how-heading" className="font-display text-h3 font-bold text-ink">
        How returning works
      </h2>
      <ol className="mt-3 flex flex-col gap-3">
        {steps.map((step, i) => (
          <li key={step.title} className="flex gap-3">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-pill bg-teal font-display text-small font-bold text-white">
              {i + 1}
            </span>
            <span className="text-small">
              <span className="block font-bold text-ink">{step.title}</span>
              <span className="text-stone">{step.body}</span>
            </span>
          </li>
        ))}
      </ol>
      <Link href="/how-it-works" className="link mt-3 inline-flex min-h-11 items-center text-small font-bold">
        How it works
      </Link>
    </section>
  );
}
