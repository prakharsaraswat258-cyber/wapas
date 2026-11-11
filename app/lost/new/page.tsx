import type { Metadata } from "next";
import Link from "next/link";
import { Clock, Hand } from "lucide-react";
import { FoundCard } from "@/components/found/FoundCard";
import { LostSearchForm, type WhenChoice } from "@/components/lost/LostSearchForm";
import { SaveLostReport } from "@/components/lost/SaveLostReport";
import { ScrollHere } from "@/components/lost/ScrollHere";
import { nearestDesk } from "@/lib/desks";
import { getReferenceData, type PublicPost } from "@/lib/found/data";
import { searchFoundPosts } from "@/lib/lost/data";
import { olderTag } from "@/lib/lost/present";
import { lostInputProblem, MAX_LOST_BLOCKS } from "@/lib/lost/rules";
import { daysSince, isOlderResult, lostDayBounds, lostRangeFor } from "@/lib/rules/time";

export const metadata: Metadata = {
  title: "Lost something? · Wapas",
  description: "See what's been found on campus, and get told when your thing turns up.",
};

const WHENS: WhenChoice[] = ["today", "yesterday", "week", "dates"];

function one(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function many(value: string | string[] | undefined): string[] {
  if (Array.isArray(value)) return value;
  return typeof value === "string" ? value.split(",") : [];
}

// O-1 Lost something? Search first (works signed out), then, if nothing fits,
// a private lost report (rules L1-L5, D4).
export default async function Page({ searchParams }: PageProps<"/lost/new">) {
  const params = await searchParams;
  const now = new Date();
  const { blocks, categories, desks } = await getReferenceData();

  const category = categories.find((c) => c.slug === one(params.category)) ?? null;
  // "blocks" from the form; "block" from an empty state's "Tell me when something turns up".
  const slugs = [...new Set([...many(params.blocks), ...many(params.block)])];
  const picked = blocks.filter((b) => slugs.includes(b.slug)).slice(0, MAX_LOST_BLOCKS);
  const whenParam = one(params.when);
  const when = WHENS.includes(whenParam as WhenChoice) ? (whenParam as WhenChoice) : null;
  const range =
    when === "dates"
      ? { from: one(params.from) ?? "", to: one(params.to) ?? "" }
      : when
        ? lostRangeFor(when, now)
        : null;

  const searching = Boolean(category && picked.length > 0 && range);
  const problem =
    searching && range
      ? lostInputProblem({ categoryId: category!.id, blockIds: picked.map((b) => b.id), ...range }, now)
      : null;
  const input =
    searching && !problem && range
      ? { categoryId: category!.id, blockIds: picked.map((b) => b.id), from: range.from, to: range.to }
      : null;

  const results: PublicPost[] = input ? await searchFoundPosts(input) : [];
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const deskById = new Map(desks.map((d) => [d.id, d]));
  const visible = results.filter((p) => blockById.has(p.block_id) && categoryById.has(p.category_id));
  const recent = visible.filter((p) => !isOlderResult(p.created_at, now));
  const older = visible.filter((p) => isOlderResult(p.created_at, now));

  // The nearest listed desk for each chosen block, once each.
  const handIns = [
    ...new Map(
      picked.map((b) => nearestDesk(b, blocks, desks)).filter((d) => d !== null).map((d) => [d.id, d]),
    ).values(),
  ];

  const resultCard = (post: PublicPost, isOlder: boolean) => (
    <li key={post.short_id} className="flex flex-col gap-2">
      <FoundCard
        post={post}
        block={blockById.get(post.block_id)!}
        category={categoryById.get(post.category_id)!}
        desk={post.desk_id ? (deskById.get(post.desk_id) ?? null) : null}
        now={now}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        {isOlder ? (
          <p className="flex items-center gap-1.5 text-small text-stone">
            <Clock className="size-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
            {olderTag(daysSince(post.created_at, now))}
          </p>
        ) : (
          <span />
        )}
        <Link
          href={`/item/${post.short_id}/claim`}
          className="inline-flex min-h-11 items-center gap-2 rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
        >
          <Hand className="size-5" strokeWidth={1.75} aria-hidden="true" />
          This is mine
        </Link>
      </div>
    </li>
  );

  return (
    <section className="px-side pt-6 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Lost something?</h1>
      <p className="mt-1 text-stone">Look here first. If it hasn&apos;t turned up yet, we&apos;ll tell you when it does.</p>

      <div className="mt-6">
        <LostSearchForm
          key={JSON.stringify([category?.slug, picked.map((b) => b.slug), when, range])}
          categories={categories}
          // Picked blocks first, so a pre-picked one isn't hidden off the edge of the row.
          blocks={[...picked, ...blocks.filter((b) => !picked.includes(b))]}
          bounds={lostDayBounds(now)}
          initial={{
            category: category?.slug ?? null,
            blocks: picked.map((b) => b.slug),
            when,
            from: when === "dates" ? (range?.from ?? "") : "",
            to: when === "dates" ? (range?.to ?? "") : "",
          }}
        />
      </div>

      {problem && (
        <p role="alert" className="mt-4 text-small font-bold text-alert">
          {problem}
        </p>
      )}

      {input && category && (
        <div className="mt-10 flex flex-col gap-6">
          <ScrollHere id={JSON.stringify(input)} />
          <h2 aria-live="polite" className="font-display text-h2 font-bold text-ink">
            {visible.length === 0
              ? "Nothing like it posted yet."
              : visible.length === 1
                ? "1 found item could be yours"
                : `${visible.length} found items could be yours`}
          </h2>

          {recent.length > 0 && (
            <ul aria-label="Found items that could be yours" className="flex flex-col gap-6">
              {recent.map((p) => resultCard(p, false))}
            </ul>
          )}
          {older.length > 0 && (
            <>
              <h3 className="font-display text-h3 font-bold text-ink">Posted earlier</h3>
              <ul aria-label="Posted earlier" className="flex flex-col gap-6">
                {older.map((p) => resultCard(p, true))}
              </ul>
            </>
          )}

          <SaveLostReport
            input={input}
            category={category}
            blockNames={picked.map((b) => b.name)}
            categories={categories.map((c) => ({ id: c.id, name: c.name }))}
            blocks={blocks.map((b) => ({ id: b.id, name: b.name }))}
            hasResults={visible.length > 0}
          >
            {handIns.length > 0 ? (
              <>
                <p>Items are often handed to:</p>
                <ul className="mt-1 flex flex-col gap-1">
                  {handIns.map((d) => (
                    <li key={d.id}>
                      <strong>{d.name}</strong>, {d.hours}
                    </li>
                  ))}
                </ul>
                <p className="mt-3">Or we can tell you the moment someone posts one near there.</p>
              </>
            ) : (
              <p>We can tell you the moment someone posts one near there.</p>
            )}
          </SaveLostReport>
        </div>
      )}
    </section>
  );
}
