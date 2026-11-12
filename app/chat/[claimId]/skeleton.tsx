import { Bone, SkeletonRegion } from "@/components/shell/Skeleton";

export default function ChatSkeleton() {
  return (
    <SkeletonRegion
      label="Loading this chat"
      className="flex min-h-[calc(100dvh-var(--spacing-bar)-56px)] flex-col px-side pt-4"
    >
      <Bone className="h-6 w-24" />
      <div className="mt-4 flex items-center gap-3">
        <Bone className="size-14 shrink-0" />
        <div className="flex flex-1 flex-col gap-2">
          <Bone className="h-6 w-1/2" />
          <Bone className="h-4 w-1/3" />
        </div>
      </div>
      <div className="mt-6 flex flex-1 flex-col gap-3">
        <Bone className="h-10 w-2/3 rounded-pill" />
        <Bone className="h-10 w-1/2 self-end rounded-pill" />
        <Bone className="h-10 w-3/5 rounded-pill" />
      </div>
      <Bone className="mt-4 mb-4 h-12 w-full rounded-pill" />
    </SkeletonRegion>
  );
}
