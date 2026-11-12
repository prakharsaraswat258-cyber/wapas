import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-6 pb-10">
      <h1 className="font-display text-h1 font-bold text-ink">Where to hand it in</h1>
      <p className="mt-2 text-stone">
        Listed desks, block by block. Each one has agreed to hold found items, and we check them by hand.
      </p>
      <SkeletonRegion label="Loading desks" className="mt-6 flex flex-col gap-8">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="flex flex-col gap-3">
            <Bone className="h-7 w-28 rounded-pill" />
            <Bone className="h-24 w-full" />
          </div>
        ))}
      </SkeletonRegion>
    </section>
  );
}
