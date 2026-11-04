import Link from "next/link";

export default function Home() {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">
        Found items will show here
      </h1>
      <p className="mt-2 text-stone">Found something? Post it in a minute.</p>
      <Link
        href="/found/new"
        className="mt-6 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
      >
        Post a found item
      </Link>
    </section>
  );
}
