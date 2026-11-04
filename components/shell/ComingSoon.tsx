import Link from "next/link";

export function ComingSoon({ title, message = "Coming soon." }: { title: string; message?: string }) {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
      <p className="mt-2 text-stone">{message}</p>
      <Link
        href="/"
        className="mt-6 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        See found items
      </Link>
    </section>
  );
}
