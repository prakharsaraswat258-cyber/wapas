import type { Metadata } from "next";
import { BlockTag } from "@/components/found/BlockTag";
import { PostItLink } from "@/components/found/PostItLink";
import { lostDaysLabel } from "@/lib/format/time";
import { getReferenceData } from "@/lib/found/data";
import { getLookingFor } from "@/lib/lost/data";

export const metadata: Metadata = {
  title: "Looking for · Wapas",
  description: "What people on campus have lost, by block. Found one? Post it in a minute.",
};

// "Looking for" (rule L6): what people lost, grouped by block. Category, block,
// days and a count only. Never a description, name or photo.
export default async function Page() {
  const now = new Date();
  const [{ blocks, categories }, rows] = await Promise.all([getReferenceData(), getLookingFor()]);
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const visible = rows.filter((r) => categoryById.has(r.category_id));
  const groups = blocks
    .map((b) => ({ block: b, rows: visible.filter((r) => r.block_id === b.id) }))
    .filter((g) => g.rows.length > 0);

  return (
    <section className="px-side pt-6 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Looking for</h1>
      <p className="mt-1 text-stone">What people have lost, by block. If you&apos;ve found one, they&apos;ll be told first.</p>

      {groups.length === 0 ? (
        <p className="mt-6 text-ink">Nobody&apos;s looking for anything right now.</p>
      ) : (
        <div className="mt-6 flex flex-col gap-6">
          {groups.map(({ block, rows: blockRows }) => (
            <div key={block.id}>
              <h2>
                <BlockTag name={block.name} />
              </h2>
              <ul aria-label={`Looking for in ${block.name}`} className="mt-3 flex flex-col divide-y divide-line rounded-card border border-line bg-white">
                {blockRows.map((r) => (
                  <li key={`${r.category_id}-${r.lost_from}-${r.lost_to}`} className="flex items-baseline justify-between gap-3 px-4 py-3">
                    <span className="text-ink">
                      <strong>{categoryById.get(r.category_id)!.name}</strong>
                      <span className="text-stone"> · {lostDaysLabel(r.lost_from, r.lost_to, now)}</span>
                    </span>
                    <span className="shrink-0 text-small text-stone">
                      {r.people === 1 ? "1 person" : `${r.people} people`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <div className="mt-8">
        <PostItLink />
      </div>
    </section>
  );
}
