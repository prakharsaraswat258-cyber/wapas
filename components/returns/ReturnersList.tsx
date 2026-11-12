import { BadgeTag } from "@/components/returns/BadgeTag";
import type { Returner } from "@/lib/returns/data";
import { badgeName } from "@/lib/returns/rules";

/** One month of Returners: first name, highest badge, returns that month. Nothing else (R4). */
export function ReturnersList({ label, returners }: { label: string; returners: Returner[] }) {
  return (
    <ul aria-label={label} className="mt-3 flex flex-col divide-y divide-line rounded-card border border-line bg-white">
      {returners.map((r, i) => (
        <li key={`${r.firstName}-${i}`} className="flex min-h-16 items-center gap-3 px-4 py-3">
          {r.badge ? (
            <BadgeTag level={r.badge} className="h-8 w-[51px] shrink-0" title="" />
          ) : (
            <span aria-hidden="true" className="w-[51px] shrink-0" />
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-display text-h3 font-bold text-ink">{r.firstName}</span>
            {r.badge && <span className="block text-small text-stone">Badge: {badgeName(r.badge)}</span>}
          </span>
          <span className="shrink-0 text-right">
            <span className="block font-display text-h2 font-bold text-teal">{r.returns}</span>
            <span className="block text-small text-stone">{r.returns === 1 ? "return" : "returns"}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
