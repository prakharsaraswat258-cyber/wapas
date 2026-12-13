import { HomeHero } from "@/components/home/HomeHero";
import { CardGridSkeleton, ChipRowSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

// Home while it loads: the real title straight away (it needs no data), the chips
// and cards as shapes in their exact places.
export default function Loading() {
  return (
    <div data-wide className="px-side pt-5 pb-6 lg:px-8 lg:pt-10">
      <HomeHero countLine={null} />
      <SkeletonRegion label="Loading found items" className="mt-5 flex flex-col gap-5 lg:mt-8">
        <div className="flex flex-col gap-2">
          <ChipRowSkeleton />
          <ChipRowSkeleton widths={["w-28", "w-20", "w-24", "w-16", "w-20"]} />
        </div>
        <CardGridSkeleton />
      </SkeletonRegion>
    </div>
  );
}
