import { RowListSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Inbox</h1>
      <SkeletonRegion label="Loading your updates" className="mt-4">
        <RowListSkeleton />
      </SkeletonRegion>
    </section>
  );
}
