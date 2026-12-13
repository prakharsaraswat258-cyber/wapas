import Link from "next/link";
import { Eye } from "lucide-react";
import { lostDaysLabel } from "@/lib/format/time";
import type { Block, Category } from "@/lib/found/data";
import type { LookingFor } from "@/lib/lost/data";

/** One "Looking for" line: "Water bottle · Block 34 · Mon (2)". Basics only (rule L6). */
export function lookingForLine(row: LookingFor, category: Category, block: Block | null, now: Date): string {
  const parts = [category.name, ...(block ? [block.name] : []), lostDaysLabel(row.lost_from, row.lost_to, now)];
  return `${parts.join(" · ")} (${row.people})`;
}

/** The feed's "Looking for" strip: a few lines, then a link to the full list. Nothing when nobody's looking. */
export function LookingForStrip({
  rows,
  blocks,
  categories,
  now,
}: {
  rows: LookingFor[];
  blocks: Block[];
  categories: Category[];
  now: Date;
}) {
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const visible = rows.filter((r) => categoryById.has(r.category_id) && blockById.has(r.block_id));
  if (visible.length === 0) return null;
  return (
    <aside aria-labelledby="looking-for-heading" className="mt-4 rounded-card border border-line bg-white p-4 lg:mt-0">
      <div className="flex items-center justify-between gap-3">
        <h2 id="looking-for-heading" className="flex items-center gap-2 font-display text-h3 font-bold text-ink">
          <span className="flex size-8 items-center justify-center rounded-pill bg-teal-soft text-teal">
            <Eye className="size-4" strokeWidth={1.75} aria-hidden="true" />
          </span>
          Looking for
        </h2>
        <Link href="/looking-for" className="link inline-flex min-h-11 items-center text-small font-bold">
          See all
        </Link>
      </div>
      <ul className="mt-2 flex flex-col divide-y divide-line text-small text-ink" data-testid="looking-for">
        {visible.slice(0, 3).map((r) => (
          <li key={`${r.category_id}-${r.block_id}-${r.lost_from}-${r.lost_to}`} className="py-2">
            {lookingForLine(r, categoryById.get(r.category_id)!, blockById.get(r.block_id)!, now)}
          </li>
        ))}
      </ul>
      <p className="mt-2 text-small text-stone">Found one of these? Post it, and they&apos;ll be told first.</p>
    </aside>
  );
}
