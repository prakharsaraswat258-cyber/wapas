import { RowListSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-6 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Looking for</h1>
      <p className="mt-1 text-stone">What people have lost, by block. If you&apos;ve found one, they&apos;ll be told first.</p>
      <SkeletonRegion label="Loading" className="mt-6">
        <RowListSkeleton />
      </SkeletonRegion>
    </section>
  );
}
