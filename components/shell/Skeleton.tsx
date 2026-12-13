import type { ReactNode } from "react";

// Loading placeholders: silent grey shapes in the real layout, so nothing jumps
// when the data arrives. The pulse is off for anyone who prefers reduced motion.
// Screen readers hear one short status line, never the shapes.

export function Bone({ className = "" }: { className?: string }) {
  return <div aria-hidden="true" className={`rounded-inner bg-paper-deep motion-safe:animate-pulse ${className}`} />;
}

export function SkeletonRegion({
  label,
  className = "",
  wide = false,
  children,
}: {
  label: string;
  className?: string;
  /** Opt out of the 36rem reading column, for skeletons of wide pages. */
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <div aria-busy="true" className={className} data-wide={wide ? "" : undefined}>
      <span role="status" className="sr-only">
        {label}
      </span>
      {children}
    </div>
  );
}

/** One feed card: 4:3 photo with the tag's place, title, status pill. */
export function CardSkeleton() {
  return (
    <div aria-hidden="true" className="overflow-hidden rounded-card border border-line bg-white">
      <div className="relative aspect-[4/3] bg-paper-deep motion-safe:animate-pulse">
        <div className="absolute top-3 left-0 h-8 w-24 bg-line" />
      </div>
      <div className="flex flex-col gap-2 p-4">
        <Bone className="h-7 w-1/2" />
        <Bone className="h-7 w-3/4 rounded-pill" />
      </div>
    </div>
  );
}

/** The feed as it lays out: one column on phones, two from 640 px, three on desktop. */
export function CardGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={i >= 4 ? "hidden lg:block" : i >= 2 ? "hidden sm:block" : undefined}>
          <CardSkeleton />
        </div>
      ))}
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
    <div aria-hidden="true" className="-mx-side overflow-hidden lg:mx-0">
      <div className="flex w-max gap-2 px-side py-1 lg:px-0">
        {widths.map((w, i) => (
          <div key={i} className={`h-10 rounded-pill border border-line bg-white motion-safe:animate-pulse ${w}`} />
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
