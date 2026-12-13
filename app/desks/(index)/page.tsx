import type { Metadata } from "next";
import Link from "next/link";
import { BlockDesks } from "@/components/found/BlockDesks";
import { BlockTag } from "@/components/found/BlockTag";
import { getReferenceData } from "@/lib/found/data";

export const metadata: Metadata = {
  title: "Desks · Wapas",
  description: "Where to hand in something you found on campus, block by block.",
};

export default async function DesksPage() {
  const { blocks, desks } = await getReferenceData();

  return (
    <section data-wide className="mx-auto w-full max-w-[1040px] px-side pt-6 pb-10 lg:px-8 lg:pt-14">
      <p className="eyebrow">Desks</p>
      <h1 className="mt-1 font-display text-h1 font-bold text-ink lg:text-[40px] lg:leading-[44px]">Where to hand it in</h1>
      <p className="mt-2 max-w-[36rem] text-stone">
        Listed desks, block by block. Each one has agreed to hold found items, and we check them by hand.
      </p>

      {blocks.length === 0 ? (
        <p className="mt-6 text-stone">No blocks listed yet.</p>
      ) : (
        <ul className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-x-10">
          {blocks.map((block) => (
            <li key={block.id} className="min-w-0">
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2>
                  <BlockTag name={block.name} />
                </h2>
                <Link
                  href={`/desks/${block.slug}`}
                  className="inline-flex min-h-11 items-center text-small link"
                >
                  Found items here
                </Link>
              </div>
              <BlockDesks block={block} blocks={blocks} desks={desks} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
