import { Clock, MapPin } from "lucide-react";
import { DESK_KIND_LABEL } from "@/lib/desks";
import { formatDate } from "@/lib/format/time";
import type { Desk } from "@/lib/found/data";

export function DeskCard({ desk, headingLevel = 3 }: { desk: Desk; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <div className="h-full rounded-card border border-line bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <Heading className="font-display text-h3 font-bold text-ink">{desk.name}</Heading>
        <span className="mt-0.5 shrink-0 rounded-pill bg-teal-soft px-2.5 text-xsmall leading-6 font-bold text-teal">
          {DESK_KIND_LABEL[desk.kind] ?? desk.kind}
        </span>
      </div>
      <p className="mt-2 flex gap-2 text-ink">
        <MapPin className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        <span>{desk.where_in_block}</span>
      </p>
      <p className="mt-1 flex gap-2 text-ink">
        <Clock className="mt-0.5 size-5 shrink-0 text-teal" strokeWidth={1.75} aria-hidden="true" />
        <span>{desk.hours}</span>
      </p>
      {desk.last_checked_on && (
        <p className="mt-3 border-t border-line pt-2 text-small text-stone">Last checked {formatDate(desk.last_checked_on)}</p>
      )}
    </div>
  );
}
