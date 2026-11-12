import Link from "next/link";
import { ReturnersToggle } from "@/components/me/ReturnersToggle";
import { BadgeTag } from "@/components/returns/BadgeTag";
import type { Block, Category } from "@/lib/found/data";
import { formatShortDate } from "@/lib/format/time";
import type { MyPoints } from "@/lib/returns/data";
import { BADGE_LEVELS, badgeName, nextBadge } from "@/lib/returns/rules";

// Me → Points & badges. Points come only from owner-confirmed returns (R1);
// they have no cash value and can't be transferred (M3), so there's nothing to
// redeem here.
export function PointsTab({ data, blocks, categories }: { data: MyPoints; blocks: Block[]; categories: Category[] }) {
  const earned = new Set(data.badges.map((b) => b.level));
  const confirmed = data.returns.length;
  // Badges count returns that earned points (so trading fake returns can't farm them).
  const rewarded = data.returns.filter((r) => r.points_given > 0).length;
  const next = nextBadge(rewarded);

  return (
    <>
      <h2 className="mt-6 font-display text-h2 font-bold text-ink">Points &amp; badges</h2>

      <div className="mt-3 flex items-baseline gap-2 rounded-card border border-line bg-white p-4">
        <span data-testid="points-total" className="font-display text-number font-bold text-teal">
          {data.points}
        </span>
        <span className="text-ink">{data.points === 1 ? "point" : "points"}</span>
      </div>
      <p className="mt-2 text-small text-stone">
        You earn 10 points each time an owner confirms they got their item back. Points have no cash value.
      </p>

      <h3 className="mt-6 font-display text-h3 font-bold text-ink">Badges</h3>
      {data.badges.length === 0 && <p className="mt-1 text-stone">Return something to earn your first badge.</p>}
      <ul aria-label="Badges" className="mt-3 grid grid-cols-2 gap-3">
        {BADGE_LEVELS.map((level) => {
          const has = earned.has(level);
          return (
            <li
              key={level}
              className={`flex items-center gap-3 rounded-card border p-3 ${has ? "border-teal bg-white" : "border-dashed border-line bg-paper"}`}
            >
              <BadgeTag level={level} earned={has} title="" className="h-10 w-16 shrink-0" />
              <span className="min-w-0">
                <span className={`block font-bold ${has ? "text-ink" : "text-stone"}`}>{badgeName(level)}</span>
                <span className="block text-small text-stone">{has ? "Earned" : "Not yet"}</span>
              </span>
            </li>
          );
        })}
      </ul>
      {next && rewarded > 0 && (
        <p className="mt-2 text-small text-stone">
          {next - rewarded} more {next - rewarded === 1 ? "return" : "returns"} to your next badge.
        </p>
      )}

      <div className="mt-6 rounded-card border border-line bg-white p-4">
        <ReturnersToggle on={data.onReturnersList} />
        <Link href="/returners" className="mt-1 inline-flex min-h-11 items-center text-small text-teal underline underline-offset-4">
          See this month&apos;s Returners
        </Link>
      </div>

      <h3 className="mt-6 font-display text-h3 font-bold text-ink">Your returns</h3>
      {confirmed === 0 ? (
        <p className="mt-1 text-stone">Returns show here once the owner confirms they got it back.</p>
      ) : (
        <ul aria-label="Your returns" className="mt-2 flex flex-col divide-y divide-line rounded-card border border-line bg-white">
          {data.returns.map((r) => {
            const category = categories.find((c) => c.id === r.category_id);
            const block = blocks.find((b) => b.id === r.block_id);
            const what = category ? (category.slug === "id-card" ? "ID card" : category.name) : "An item";
            return (
              <li key={r.id} className="flex items-baseline justify-between gap-3 px-4 py-3">
                <span className="text-ink">
                  {[what, block?.name, formatShortDate(r.owner_confirmed_at)].filter(Boolean).join(" · ")}
                </span>
                <span className="shrink-0 text-small text-stone">{r.points_given > 0 ? `+${r.points_given}` : "0"}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
