import type { Metadata } from "next";
import Link from "next/link";
import { ChipRow, type Chip } from "@/components/found/ChipRow";
import { BlockFilter } from "@/components/home/BlockFilter";
import { LostAlert } from "@/components/lost/LostAlert";
import { LostResultRow } from "@/components/lost/LostResultRow";
import { nearestDesk } from "@/lib/desks";
import { getOpenPosts, getReferenceData, type PublicPost } from "@/lib/found/data";
import { SOMEWHERE_ELSE_SLUG } from "@/lib/found/places";
import { browseLost, countLine, OTHER_CATEGORY_SLUG, placeIds } from "@/lib/lost/browse";

export const metadata: Metadata = {
  title: "Lost something? · Wapas",
  description: "See what's been handed in on campus, and get told when your thing turns up.",
};

function one(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) return value[0];
  return typeof value === "string" ? value.split(",")[0] : undefined;
}

function lostHref(params: { category?: string; near?: string; report?: boolean }) {
  const query = new URLSearchParams();
  if (params.category) query.set("category", params.category);
  if (params.near) query.set("near", params.near);
  if (params.report) query.set("report", "1");
  const text = query.toString();
  return text ? `/lost/new?${text}` : "/lost/new";
}

// O-1 Lost something? Results first: every open found item shows straight away,
// and one tap on what was lost (and optionally where) narrows it. Nothing to fill
// in before seeing anything. If it isn't there, one card turns on an alert
// (rules L1-L5), and sign-in waits until that moment (S1).
export default async function Page({ searchParams }: PageProps<"/lost/new">) {
  const params = await searchParams;
  const now = new Date();
  const [{ blocks, categories, desks }, posts] = await Promise.all([getReferenceData(), getOpenPosts(now)]);

  const category = categories.find((c) => c.slug === one(params.category)) ?? null;
  // "near" from this page; "block" or "blocks" from older links (empty states, emails).
  const placeSlug = one(params.near) ?? one(params.block) ?? one(params.blocks);
  const place = blocks.find((b) => b.slug === placeSlug && b.slug !== SOMEWHERE_ELSE_SLUG) ?? null;

  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const deskById = new Map(desks.map((d) => [d.id, d]));
  const visible = posts.filter((p) => blockById.has(p.block_id) && categoryById.has(p.category_id));

  const { main, alsoCheck } = browseLost(visible, {
    categoryId: category?.id ?? null,
    near: placeIds(place?.id ?? null, blocks),
    otherCategoryId: categories.find((c) => c.slug === OTHER_CATEGORY_SLUG)?.id ?? null,
    somewhereElseId: blocks.find((b) => b.slug === SOMEWHERE_ELSE_SLUG)?.id ?? null,
  });

  const categoryChips: Chip[] = [
    { label: "Everything", href: lostHref({ near: place?.slug }), selected: !category },
    // The picked one sits next to "Everything", so it never hides off the edge.
    ...[...categories]
      .sort((a, b) => Number(b.id === category?.id) - Number(a.id === category?.id))
      .map((c) => ({
        label: c.name,
        icon: c.icon,
        href: lostHref({ category: c.slug, near: place?.slug }),
        selected: c.id === category?.id,
      })),
  ];
  const places = blocks.filter((b) => b.slug !== SOMEWHERE_ELSE_SLUG);
  const placeOptions = places.map((b) => ({
    slug: b.slug,
    label: `Near ${b.name}`,
    href: lostHref({ category: category?.slug, near: b.slug }),
  }));
  const desk = place ? nearestDesk(place, blocks, desks) : null;
  const filtered = Boolean(category || place);
  // "Report what you lost" links open the report form straight away.
  const report = one(params.report) === "1";

  const row = (post: PublicPost) => (
    <li key={post.short_id}>
      <LostResultRow
        post={post}
        block={blockById.get(post.block_id)!}
        category={categoryById.get(post.category_id)!}
        desk={post.desk_id ? (deskById.get(post.desk_id) ?? null) : null}
        now={now}
      />
    </li>
  );

  return (
    <section className="px-side pt-6 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Lost something?</h1>
      <p className="mt-1 text-stone">Report it, or check what&apos;s been handed in below.</p>

      <div className="mt-5">
        <LostAlert
          key={`${category?.id}-${place?.id}-${report}`}
          categories={categories.map((c) => ({ id: c.id, slug: c.slug, name: c.name }))}
          places={places.map((b) => ({ id: b.id, slug: b.slug, name: b.name }))}
          categoryId={category?.id ?? null}
          blockId={place?.id ?? null}
          startOpen={report || (filtered && main.length + alsoCheck.length === 0)}
        >
          {desk ? (
            <p>
              You can also ask at <strong>{desk.name}</strong>, {desk.hours}.
            </p>
          ) : (
            <p>
              You can also ask at a{" "}
              <Link href="/desks" className="font-bold text-teal underline">
                lost and found desk
              </Link>
              .
            </p>
          )}
        </LostAlert>
      </div>

      <div className="mt-5 flex flex-col gap-3">
        <ChipRow label="Filter by item" chips={categoryChips} />
        <BlockFilter
          options={placeOptions}
          allHref={lostHref({ category: category?.slug })}
          selected={place?.slug ?? null}
          allLabel="Anywhere on campus"
          label="Filter by place"
        />
      </div>

      <div className="mt-6 flex items-baseline justify-between gap-3">
        <h2 aria-live="polite" className="font-display text-h2 font-bold text-ink">
          {countLine(main.length)}
        </h2>
        {filtered && (
          <Link href="/lost/new" scroll={false} className="shrink-0 text-small font-bold text-teal underline">
            Show all
          </Link>
        )}
      </div>
      {place && <p className="mt-1 text-small text-stone">Includes the blocks next to {place.name}.</p>}

      {main.length > 0 && (
        <ul aria-label="Found items" className="mt-4 flex flex-col gap-3">
          {main.map(row)}
        </ul>
      )}

      {alsoCheck.length > 0 && (
        <>
          <h3 className="mt-8 font-display text-h3 font-bold text-ink">Could also be it</h3>
          <p className="mt-1 text-small text-stone">
            Finders sometimes pick &quot;Something else&quot; or don&apos;t say where.
          </p>
          <ul aria-label="Could also be it" className="mt-3 flex flex-col gap-3">
            {alsoCheck.map(row)}
          </ul>
        </>
      )}

      {(main.length > 0 || alsoCheck.length > 0) && (
        <p className="mt-8 text-center text-ink">
          Not here?{" "}
          <Link
            href={`${lostHref({ category: category?.slug, near: place?.slug, report: true })}#alert`}
            className="font-bold text-teal underline"
          >
            Report what you lost
          </Link>
        </p>
      )}
    </section>
  );
}
