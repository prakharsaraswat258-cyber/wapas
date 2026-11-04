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
    <section className="px-side pt-6 pb-10">
      <h1 className="font-display text-h1 font-bold text-ink">Where to hand it in</h1>
      <p className="mt-2 text-stone">
        Listed desks, block by block. Each one has agreed to hold found items, and we check them by hand.
      </p>

      {blocks.length === 0 ? (
        <p className="mt-6 text-stone">No blocks listed yet.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-8">
          {blocks.map((block) => (
            <li key={block.id}>
              <div className="mb-3 flex items-center justify-between gap-3">
                <h2>
                  <BlockTag name={block.name} />
                </h2>
                <Link
                  href={`/desks/${block.slug}`}
                  className="inline-flex min-h-11 items-center text-small text-teal underline underline-offset-4"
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
