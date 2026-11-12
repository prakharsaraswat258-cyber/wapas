import { Bone, RowListSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <SkeletonRegion label="Loading your posts and claims" className="px-side pt-8 pb-12">
      <div className="flex items-start justify-between gap-3">
        <Bone className="h-8 w-40" />
        <Bone className="h-8 w-24" />
      </div>
      <Bone className="mt-6 h-12 w-full rounded-pill" />
      <div className="mt-6">
        <RowListSkeleton count={3} />
      </div>
    </SkeletonRegion>
  );
}
