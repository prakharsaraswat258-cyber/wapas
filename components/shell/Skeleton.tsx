import type { ReactNode } from "react";

// Loading placeholders: silent grey shapes in the real layout, so nothing jumps
// when the data arrives. The pulse is off for anyone who prefers reduced motion.
// Screen readers hear one short status line, never the shapes.

export function Bone({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-card bg-line motion-safe:animate-pulse ${className}`} />;
}

export function SkeletonRegion({
  label,
  className = "",
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div aria-busy="true" className={className}>
      <span role="status" className="sr-only">
        {label}
      </span>
      {children}
    </div>
  );
}

/** One feed card: 4:3 photo, title row, status line. */
export function CardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-card border border-line bg-white">
      <div className="aspect-[4/3] bg-line motion-safe:animate-pulse" />
      <div className="flex flex-col gap-2 p-4">
        <div className="flex items-baseline justify-between gap-3">
          <Bone className="h-7 w-1/2" />
          <Bone className="h-4 w-12" />
        </div>
        <Bone className="h-4 w-3/4" />
      </div>
    </div>
  );
}

export function CardListSkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-4">
      {Array.from({ length: count }, (_, i) => (
        <CardSkeleton key={i} />
      ))}
    </div>
  );
}

/** A horizontally scrolling row of filter chips. */
export function ChipRowSkeleton({ widths = ["w-24", "w-20", "w-16", "w-20", "w-16"] }: { widths?: string[] }) {
  return (
    <div aria-hidden="true" className="-mx-side overflow-hidden">
      <div className="flex w-max gap-2 px-side py-1">
        {widths.map((w, i) => (
          <div key={i} className={`h-10 rounded-pill border border-line bg-white ${w}`} />
        ))}
      </div>
    </div>
  );
}

/** A plain list row: a white card with two lines of text. */
export function RowSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-2 rounded-card border border-line bg-white p-3">
      <Bone className="h-5 w-2/3" />
      <Bone className="h-4 w-1/3" />
    </div>
  );
}

export function RowListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-2">
      {Array.from({ length: count }, (_, i) => (
        <RowSkeleton key={i} />
      ))}
    </div>
  );
}
