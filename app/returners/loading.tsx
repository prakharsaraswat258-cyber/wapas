import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-6 pb-10">
      <h1 className="font-display text-h1 font-bold text-ink">Returners</h1>
      <p className="mt-2 text-stone">
        People who found something and got it back to its owner. Every return here was confirmed by the owner. Thank
        you.
      </p>
      <SkeletonRegion label="Loading returners" className="mt-8 flex flex-col gap-3">
        <Bone className="h-7 w-40" />
        <Bone className="h-48 w-full" />
      </SkeletonRegion>
    </section>
  );
}
