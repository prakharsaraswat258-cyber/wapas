import Link from "next/link";
import { Compass } from "lucide-react";

export default function NotFound() {
  return (
    <section className="px-side pt-10 pb-12 lg:pt-16">
      <span className="flex size-14 items-center justify-center rounded-pill bg-teal-soft text-teal">
        <Compass className="size-7" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <h1 className="mt-5 font-display text-h1 font-bold text-ink">We couldn&apos;t find that</h1>
      <p className="mt-2 text-stone">
        The link may be wrong, or the post was taken down. Check what&apos;s been found, or the desks
        near where you lost it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/" className="inline-flex min-h-11 items-center btn-secondary">
          See found items
        </Link>
        <Link href="/desks" className="inline-flex min-h-11 items-center btn-secondary">
          See desks
        </Link>
      </div>
    </section>
  );
}
