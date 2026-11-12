import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

// The form shell while blocks and categories load. No timer here: the
// 60-second timer starts only on the real form (promise 1).
export default function Loading() {
  return (
    <SkeletonRegion label="Loading the form" className="px-side pt-6 pb-12">
      <Bone className="h-8 w-2/3" />
      <Bone className="mt-6 aspect-[4/3] w-full" />
      <div className="mt-6 grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Bone key={i} className="h-20" />
        ))}
      </div>
      <Bone className="mt-6 h-12 w-full rounded-pill" />
    </SkeletonRegion>
  );
}
