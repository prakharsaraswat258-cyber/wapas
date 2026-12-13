import { HandInCard, HowItWorksCard } from "@/components/home/HomeAside";
import { HomeHero } from "@/components/home/HomeHero";
import { CardGridSkeleton, ChipRowSkeleton, SkeletonRegion } from "@/components/shell/Skeleton";

// Home while it loads: the real hero and side column straight away (they need no
// data), the chips and cards as shapes in their exact places.
export default function Loading() {
  return (
    <div data-wide className="px-side pt-5 pb-10 lg:px-8 lg:pt-12">
      <HomeHero countLine={null} />
      <div className="mt-6 lg:mt-12 lg:grid lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-10">
        <SkeletonRegion label="Loading found items" className="mt-4 flex flex-col gap-5 lg:mt-0">
          <div className="flex flex-col gap-2 lg:gap-3">
            <ChipRowSkeleton />
            <ChipRowSkeleton widths={["w-28", "w-20", "w-24", "w-16", "w-20"]} />
          </div>
          <CardGridSkeleton />
        </SkeletonRegion>
        <div className="mt-10 hidden flex-col gap-4 lg:mt-0 lg:flex">
          <HandInCard />
          <HowItWorksCard />
        </div>
      </div>
    </div>
  );
}
