import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section data-wide className="mx-auto w-full max-w-[1040px] px-side pt-6 pb-10 lg:px-8 lg:pt-14">
      <p className="eyebrow">Desks</p>
      <h1 className="mt-1 font-display text-h1 font-bold text-ink lg:text-[40px] lg:leading-[44px]">Where to hand it in</h1>
      <p className="mt-2 max-w-[36rem] text-stone">
        Listed desks, block by block. Each one has agreed to hold found items, and we check them by hand.
      </p>
      <SkeletonRegion label="Loading desks" className="mt-8 grid gap-8 lg:grid-cols-2 lg:gap-x-10">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={`flex flex-col gap-3 ${i > 1 ? "hidden lg:flex" : ""}`}>
            <Bone className="h-8 w-28" />
            <Bone className="h-28 w-full rounded-card" />
          </div>
        ))}
      </SkeletonRegion>
    </section>
  );
}
