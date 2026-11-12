import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function Loading() {
  return (
    <section className="px-side pt-8 pb-12">
      <h1 className="font-display text-h1 font-bold text-ink">Settings</h1>
      <SkeletonRegion label="Loading your settings" className="mt-6 flex flex-col gap-4">
        <Bone className="h-24 w-full" />
        <Bone className="h-24 w-full" />
        <Bone className="h-16 w-full" />
      </SkeletonRegion>
    </section>
  );
}
