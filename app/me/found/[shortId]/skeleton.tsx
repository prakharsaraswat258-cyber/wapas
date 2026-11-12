import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function MyPostSkeleton() {
  return (
    <SkeletonRegion label="Loading your post" className="px-side pt-4 pb-12">
      <Bone className="h-6 w-16" />
      <Bone className="mt-2 aspect-[4/3] w-full" />
      <Bone className="mt-4 h-8 w-1/2" />
      <Bone className="mt-3 h-5 w-3/4" />
      <Bone className="mt-6 h-12 w-full rounded-pill" />
    </SkeletonRegion>
  );
}
