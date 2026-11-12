import { Bone, CardListSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

export default function BlockSkeleton() {
  return (
    <SkeletonRegion label="Loading desks" className="px-side pt-6 pb-10">
      <Bone className="h-8 w-28 rounded-pill" />
      <Bone className="mt-3 h-8 w-2/3" />
      <div className="mt-4 flex flex-col gap-3">
        <Bone className="h-24 w-full" />
        <Bone className="h-24 w-full" />
      </div>
      <Bone className="mt-10 h-7 w-1/2" />
      <div className="mt-4">
        <CardListSkeleton count={1} />
      </div>
    </SkeletonRegion>
  );
}
