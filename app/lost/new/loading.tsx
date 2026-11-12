import { Bone, ChipRowSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-6 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Lost something?</h1>
      <p className="mt-1 text-stone">Look here first. If it hasn&apos;t turned up yet, we&apos;ll tell you when it does.</p>
      <SkeletonRegion label="Loading the search" className="mt-6 flex flex-col gap-4">
        <ChipRowSkeleton />
        <ChipRowSkeleton widths={["w-16", "w-20", "w-16", "w-24", "w-16"]} />
        <Bone className="h-12 w-full rounded-pill" />
      </SkeletonRegion>
    </section>
  );
}
