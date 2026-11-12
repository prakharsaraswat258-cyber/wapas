import Link from "next/link";
import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function ItemSkeleton() {
  return (
    <SkeletonRegion label="Loading this item" className="pb-10">
      <div aria-hidden="true" className="aspect-[4/3] bg-line motion-safe:animate-pulse" />
      <div className="flex flex-col gap-3 px-side pt-4">
        <Bone className="h-8 w-1/2" />
        <Bone className="h-5 w-3/4" />
        <Bone className="h-5 w-2/3" />
        <Bone className="mt-4 h-12 w-full rounded-pill" />
        <Link href="/" className="mt-2 self-start text-teal underline underline-offset-4">
          See what else has been found
        </Link>
      </div>
    </SkeletonRegion>
  );
}
