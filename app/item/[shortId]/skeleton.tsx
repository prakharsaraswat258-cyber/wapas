import Link from "next/link";
import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

/** Mirrors the item page: photo, then title, facts and the "Where it is now" card. Two columns on desktop. */
export default function ItemSkeleton() {
  return (
    <SkeletonRegion label="Loading this item" className="pb-10 lg:px-8 lg:pt-6" wide>
      <div className="mx-auto w-full max-w-[1040px]">
        <Bone className="mb-4 hidden h-5 w-32 lg:block" />
        <div className="lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start lg:gap-10">
          <div aria-hidden="true" className="aspect-[4/3] bg-paper-deep motion-safe:animate-pulse lg:rounded-card" />
          <div className="flex flex-col gap-3 px-side pt-5 lg:px-0 lg:pt-0">
            <Bone className="h-9 w-1/2" />
            <div className="flex gap-2">
              <Bone className="h-8 w-28 rounded-pill" />
              <Bone className="h-8 w-32 rounded-pill" />
            </div>
            <div className="mt-3 flex flex-col gap-3 rounded-card border border-line bg-white p-4">
              <Bone className="h-6 w-40" />
              <Bone className="h-5 w-3/4" />
              <Bone className="h-12 w-full rounded-pill" />
            </div>
            <Bone className="h-11 w-full rounded-pill" />
            <Link href="/" className="mt-2 self-start link">
              See what else has been found
            </Link>
          </div>
        </div>
      </div>
    </SkeletonRegion>
  );
}
