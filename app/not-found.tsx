import Link from "next/link";

export default function NotFound() {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">We couldn&apos;t find that</h1>
      <p className="mt-2 text-stone">
        The link may be wrong, or the post was taken down. Check what&apos;s been found, or the desks
        near where you lost it.
      </p>
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
        >
          See found items
        </Link>
        <Link
          href="/desks"
          className="inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
        >
          See desks
        </Link>
      </div>
    </section>
  );
}
