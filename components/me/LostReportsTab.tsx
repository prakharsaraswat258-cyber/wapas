import Link from "next/link";
import { Hand, Lock } from "lucide-react";
import { CategoryIcon } from "@/components/found/CategoryIcon";
import { FoundCard } from "@/components/found/FoundCard";
import { KeepLookingButton, LostReportControls, NotMineButton } from "@/components/lost/LostReportControls";
import { formatDate, formatDayRange } from "@/lib/format/time";
import type { Block, Category, Desk } from "@/lib/found/data";
import type { LostMatch, MyLostReport } from "@/lib/lost/data";
import { blockList } from "@/lib/lost/present";
import { isLostReportEnding, lostDayBounds } from "@/lib/rules/time";

const STATUS_TEXT: Record<MyLostReport["status"], string> = {
  open: "Open",
  found: "Got it back",
  closed: "Closed",
  expired: "Expired",
};

/** Me → My lost reports: open reports, what fits each, edit and close. */
export function LostReportsTab({
  reports,
  matches,
  blocks,
  categories,
  desks,
  now,
}: {
  reports: MyLostReport[];
  matches: LostMatch[];
  blocks: Block[];
  categories: Category[];
  desks: Desk[];
  now: Date;
}) {
  const open = reports.filter((r) => r.status === "open");
  const earlier = reports.filter((r) => r.status !== "open");
  const blockById = new Map(blocks.map((b) => [b.id, b]));
  const categoryById = new Map(categories.map((c) => [c.id, c]));
  const deskById = new Map(desks.map((d) => [d.id, d]));
  const namesOf = (ids: string[]) => ids.map((id) => blockById.get(id)?.name).filter((n): n is string => Boolean(n));

  return (
    <>
      <h2 className="mt-6 font-display text-h2 font-bold text-ink">My lost reports</h2>
      {open.length === 0 ? (
        <>
          <p className="mt-1 text-stone">No open reports. Lost something? Look for it first.</p>
          <Link
            href="/lost/new"
            className="mt-4 inline-flex min-h-11 items-center rounded-pill border-[1.5px] border-teal bg-white px-5 font-bold text-teal"
          >
            Lost something?
          </Link>
        </>
      ) : (
        <ul aria-label="My lost reports" className="mt-3 flex flex-col gap-4">
          {open.map((report) => {
            const category = categoryById.get(report.category_id);
            const fits = matches.filter((m) => m.lost_report_id === report.id);
            return (
              <li key={report.id} className="rounded-card border border-line bg-white p-4">
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-pill bg-paper text-teal">
                    <CategoryIcon icon={category?.icon ?? "package"} className="size-5" />
                  </span>
                  <div className="min-w-0">
                    <h3 className="font-display text-h3 font-bold text-ink">{category?.name ?? "Item"}</h3>
                    <p className="text-small text-ink">
                      {blockList(namesOf(report.block_ids))}, {formatDayRange(report.lost_from, report.lost_to)}
                    </p>
                    <p className="text-small text-stone">Open until {formatDate(report.expires_at)}</p>
                  </div>
                </div>
                {isLostReportEnding(report, now) && (
                  // L7: the day-25 "Still looking?" reminder links here.
                  <div className="mt-3 flex flex-col items-start gap-2 rounded-card bg-paper p-3">
                    <p className="text-small font-bold text-ink">Still looking? Keep it open and we&apos;ll keep telling you about new posts.</p>
                    <KeepLookingButton reportId={report.id} />
                  </div>
                )}
                {report.description && (
                  <p className="mt-3 flex gap-1.5 rounded-card bg-paper p-3 text-small text-ink">
                    <Lock className="mt-0.5 size-4 shrink-0 text-stone" strokeWidth={1.75} aria-hidden="true" />
                    <span className="break-words">
                      <span className="text-stone">Only you see this: </span>
                      {report.description}
                    </span>
                  </p>
                )}

                {fits.length > 0 ? (
                  <div className="mt-4">
                    <p className="font-bold text-teal">
                      {fits.length === 1 ? "1 found item fits" : `${fits.length} found items fit`}
                    </p>
                    <ul aria-label={`Found items that fit your ${category?.name ?? "report"}`} className="mt-2 flex flex-col gap-4">
                      {fits.map((post) => {
                        const block = blockById.get(post.block_id);
                        const postCategory = categoryById.get(post.category_id);
                        if (!block || !postCategory) return null;
                        return (
                          <li key={post.short_id} className="flex flex-col gap-2">
                            <FoundCard
                              post={post}
                              block={block}
                              category={postCategory}
                              desk={post.desk_id ? (deskById.get(post.desk_id) ?? null) : null}
                              now={now}
                            />
                            <div className="flex flex-wrap items-center justify-end gap-2">
                              <NotMineButton reportId={report.id} shortId={post.short_id} />
                              <Link
                                href={`/item/${post.short_id}/claim`}
                                className="inline-flex min-h-11 items-center gap-2 rounded-pill bg-lime px-5 text-small font-bold text-ink"
                              >
                                <Hand className="size-5" strokeWidth={1.75} aria-hidden="true" />
                                This is mine
                              </Link>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-small text-stone">Nothing fits yet. We&apos;ll tell you the moment it does.</p>
                )}

                <LostReportControls
                  report={{
                    id: report.id,
                    blockIds: report.block_ids,
                    from: report.lost_from,
                    to: report.lost_to,
                    description: report.description,
                  }}
                  blocks={blocks.map((b) => ({ id: b.id, name: b.name }))}
                  bounds={lostDayBounds(now, new Date(report.created_at))}
                />
              </li>
            );
          })}
        </ul>
      )}

      {earlier.length > 0 && (
        <details className="mt-6">
          <summary className="min-h-11 cursor-pointer py-2 text-small font-bold text-teal">
            Earlier reports ({earlier.length})
          </summary>
          <ul className="flex flex-col gap-2">
            {earlier.map((r) => (
              <li key={r.id} className="rounded-card border border-line bg-white px-3 py-2 text-small">
                <span className="font-bold text-ink">{categoryById.get(r.category_id)?.name ?? "Item"}</span>
                <span className="text-stone">
                  , {blockList(namesOf(r.block_ids))}, {formatDayRange(r.lost_from, r.lost_to)}. {STATUS_TEXT[r.status]}.
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
