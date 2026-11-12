import { CardListSkeleton, ChipRowSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

// Home while the feed loads: the intro line straight away, chips and cards as shapes.
export default function Loading() {
  return (
    <section className="px-side pt-4 pb-10">
      <p className="text-stone">Found something on campus? Post it in a minute. Lost something? Look here first.</p>
      <SkeletonRegion label="Loading found items" className="mt-4 flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <ChipRowSkeleton />
          <ChipRowSkeleton widths={["w-28", "w-20", "w-24", "w-16", "w-20"]} />
        </div>
        <CardListSkeleton />
      </SkeletonRegion>
    </section>
  );
}
