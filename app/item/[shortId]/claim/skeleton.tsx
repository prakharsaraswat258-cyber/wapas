import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

/** Mirrors the claim page: back link, the item summary row, the question and its answer box. */
export default function ClaimSkeleton() {
  return (
    <SkeletonRegion label="Loading your claim" className="px-side pt-4 pb-12">
      <Bone className="h-11 w-20" />
      <div className="mt-2 flex items-center gap-3 rounded-card border border-line bg-white p-3">
        <Bone className="size-14 shrink-0" />
        <div className="flex flex-1 flex-col gap-2">
          <Bone className="h-5 w-1/2" />
          <Bone className="h-4 w-1/3" />
        </div>
      </div>
      <Bone className="mt-6 h-8 w-40" />
      <Bone className="mt-2 h-5 w-3/4" />
      <Bone className="mt-5 h-28 w-full" />
      <Bone className="mt-4 h-12 w-full rounded-pill" />
    </SkeletonRegion>
  );
}
